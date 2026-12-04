import os
import tempfile
import pytest
from unittest.mock import MagicMock
from render.video_renderer import VideoRenderer


def test_video_renderer_get_keep_segments():
    mock_minio = MagicMock()
    renderer = VideoRenderer(minio_client=mock_minio)

    cuts = [
        {"start": 10.0, "end": 15.0},
        {"start": 30.0, "end": 40.0}
    ]
    total_duration = 100.0

    keep = renderer._get_keep_segments(cuts, total_duration)
    assert keep == [(0.0, 10.0), (15.0, 30.0), (40.0, 100.0)]


def test_video_renderer_get_keep_segments_no_cuts():
    mock_minio = MagicMock()
    renderer = VideoRenderer(minio_client=mock_minio)

    cuts = []
    total_duration = 50.0
    keep = renderer._get_keep_segments(cuts, total_duration)
    assert keep == [(0.0, 50.0)]


def test_video_renderer_create_concat_file():
    mock_minio = MagicMock()
    renderer = VideoRenderer(minio_client=mock_minio)

    with tempfile.TemporaryDirectory() as tmpdir:
        concat_file = os.path.join(tmpdir, "concat.txt")
        segments = [(0.0, 10.0), (15.0, 25.0)]
        video_path = "/tmp/sample.mp4"

        renderer._create_concat_file(segments, video_path, concat_file)
        assert os.path.exists(concat_file)

        with open(concat_file, "r", encoding="utf-8") as f:
            lines = f.readlines()

        assert len(lines) == 7
        assert lines[0] == "ffconcat version 1.0\n"
        assert "inpoint 0.0\n" in lines
        assert "outpoint 10.0\n" in lines
        assert "inpoint 15.0\n" in lines
        assert "outpoint 25.0\n" in lines


def test_probe_video_stream_spec_parses_audio_and_rotation(monkeypatch):
    import json
    import subprocess
    from render.video_renderer import VideoRenderer

    renderer = VideoRenderer(minio_client=MagicMock())

    # 1. Audio stream + 90-degree vertical rotation -> w/h flipped, has_audio=True
    payload = json.dumps({
        "streams": [
            {
                "codec_type": "video",
                "width": 1920,
                "height": 1080,
                "r_frame_rate": "30/1",
                "tags": {"rotate": "90"},
            },
            {"codec_type": "audio", "channels": 2},
        ]
    })
    monkeypatch.setattr(
        subprocess,
        "run",
        lambda *a, **kw: MagicMock(returncode=0, stdout=payload, stderr=""),
    )
    w, h, fps, has_audio = renderer._probe_video_stream_spec("dummy.mp4")
    assert (w, h, fps, has_audio) == (1080, 1920, 30.0, True)

    # 2. Video-only stream -> has_audio=False
    payload_no_audio = json.dumps({
        "streams": [{"codec_type": "video", "width": 1280, "height": 720, "r_frame_rate": "25/1"}]
    })
    monkeypatch.setattr(
        subprocess,
        "run",
        lambda *a, **kw: MagicMock(returncode=0, stdout=payload_no_audio, stderr=""),
    )
    assert renderer._probe_video_stream_spec("silent.mp4") == (1280, 720, 25.0, False)


def test_probe_video_stream_spec_safe_fallback_preserves_audio(monkeypatch):
    import subprocess
    from render.video_renderer import VideoRenderer

    renderer = VideoRenderer(minio_client=MagicMock())

    def _boom(*args, **kwargs):
        raise RuntimeError("ffprobe crashed")

    monkeypatch.setattr(subprocess, "run", _boom)
    w, h, fps, has_audio = renderer._probe_video_stream_spec("broken.mp4")
    assert (w, h, fps) == (1920, 1080, 30.0)
    assert has_audio is True

    monkeypatch.setattr(
        subprocess,
        "run",
        lambda *a, **kw: MagicMock(returncode=1, stdout="", stderr="err"),
    )
    assert renderer._probe_video_stream_spec("err.mp4")[3] is True


def test_detect_single_ear_pan_filter(monkeypatch, tmp_path):
    import subprocess
    from render.audio_mixer import AudioMixer

    dummy = tmp_path / "mic.mp4"
    dummy.write_bytes(b"fake")

    def _make_astats(fl_db: float, fr_db: float) -> str:
        return (
            "Channel: 1\n"
            f"RMS level dB: {fl_db}\n"
            "Peak level dB: -6.0\n"
            "Channel: 2\n"
            f"RMS level dB: {fr_db}\n"
            "Peak level dB: -6.0\n"
            "Overall\n"
        )

    def _mock_probe_and_stats(fl_db: float, fr_db: float):
        def _runner(cmd, *args, **kwargs):
            if cmd[0] == "ffprobe":
                return MagicMock(returncode=0, stdout="channels=2\nduration=120.0\n", stderr="")
            return MagicMock(returncode=0, stdout="", stderr=_make_astats(fl_db, fr_db))
        return _runner

    # Right-only lapel mic (FL=-74.3, FR=-30.9) -> copy c1 to both ears
    monkeypatch.setattr(subprocess, "run", _mock_probe_and_stats(-74.3, -30.9))
    assert AudioMixer.detect_single_ear_pan_filter(str(dummy)) == "pan=stereo|c0=c1|c1=c1"

    # Left-only lapel mic with preamp floor (FL=-14.5, FR=-37.5) -> copy c0 to both ears
    monkeypatch.setattr(subprocess, "run", _mock_probe_and_stats(-14.5, -37.5))
    assert AudioMixer.detect_single_ear_pan_filter(str(dummy)) == "pan=stereo|c0=c0|c1=c0"

    # Balanced stereo -> None
    monkeypatch.setattr(subprocess, "run", _mock_probe_and_stats(-18.0, -19.2))
    assert AudioMixer.detect_single_ear_pan_filter(str(dummy)) is None


def test_color_grading_filters_percent_and_bw_parity():
    from render.video_renderer import VideoRenderer

    # Neutral percent with explicit scale -> no filters
    assert VideoRenderer._get_color_grading_filters({
        "brightness": 100, "contrast": 100, "saturation": 100, "temperature": 0, "scale": "percent"
    }) == []

    # Neutral percent WITHOUT explicit scale -> no filters
    assert VideoRenderer._get_color_grading_filters({
        "brightness": 100, "contrast": 100, "saturation": 100, "temperature": 0
    }) == []

    # Black & White preset (saturation=0 must stay 0.000!)
    assert VideoRenderer._get_color_grading_filters({
        "brightness": 100, "contrast": 120, "saturation": 0, "temperature": 0, "scale": "percent"
    }) == ["eq=brightness=0.000:contrast=1.200:saturation=0.000"]

    # Cinematic preset -> exact 1:1 degree parity for temperature/hue
    assert VideoRenderer._get_color_grading_filters({
        "brightness": 95, "contrast": 115, "saturation": 90, "temperature": 8, "scale": "percent"
    }) == ["eq=brightness=-0.050:contrast=1.150:saturation=0.900", "hue=h=8.00"]
