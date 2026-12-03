import os
import sys

WORKER_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if WORKER_ROOT not in sys.path:
    sys.path.insert(0, WORKER_ROOT)

from pipeline.video_merger import PartSpec, VideoMerger
from render.timeline_mapper import TimelineMapper


def test_video_merger_can_stream_copy_exact_match():
    specs = [
        PartSpec(
            path="p1.mp4",
            codec="h264",
            profile="high",
            pix_fmt="yuv420p",
            width=1920,
            height=1080,
            sar="1:1",
            rotation=0,
            color_transfer="bt709",
            fps=30.0,
            duration=10.0,
            has_audio=True,
            audio_codec="aac",
            audio_sample_rate=48000,
            audio_channels=2,
        ),
        PartSpec(
            path="p2.mp4",
            codec="h264",
            profile="high",
            pix_fmt="yuv420p",
            width=1920,
            height=1080,
            sar="1:1",
            rotation=0,
            color_transfer="bt709",
            fps=30.0,
            duration=12.0,
            has_audio=True,
            audio_codec="aac",
            audio_sample_rate=48000,
            audio_channels=2,
        ),
    ]
    assert VideoMerger.can_stream_copy(specs) is True


def test_video_merger_rejects_stream_copy_on_mismatch():
    base = PartSpec(
        path="p1.mp4",
        codec="h264",
        profile="high",
        pix_fmt="yuv420p",
        width=1920,
        height=1080,
        sar="1:1",
        rotation=0,
        color_transfer="bt709",
        fps=30.0,
        duration=10.0,
        has_audio=True,
        audio_codec="aac",
        audio_sample_rate=48000,
        audio_channels=2,
    )
    diff_res = PartSpec(**{**base.__dict__, "path": "p2.mp4", "width": 1280, "height": 720})
    diff_fps = PartSpec(**{**base.__dict__, "path": "p2.mp4", "fps": 60.0})
    diff_rot = PartSpec(**{**base.__dict__, "path": "p2.mp4", "rotation": 90})
    hdr_part = PartSpec(**{**base.__dict__, "path": "p2.mp4", "color_transfer": "smpte2084"})
    no_audio = PartSpec(**{**base.__dict__, "path": "p2.mp4", "has_audio": False})

    assert VideoMerger.can_stream_copy([base, diff_res]) is False
    assert VideoMerger.can_stream_copy([base, diff_fps]) is False
    assert VideoMerger.can_stream_copy([base, diff_rot]) is False
    assert VideoMerger.can_stream_copy([base, hdr_part]) is False
    assert VideoMerger.can_stream_copy([base, no_audio]) is False


def test_video_merger_build_normalize_command_silent_anullsrc():
    silent_spec = PartSpec(
        path="silent.mp4",
        codec="h264",
        width=1080,
        height=1920,
        fps=30.0,
        duration=6.5,
        has_audio=False,
    )
    cmd = VideoMerger.build_normalize_command(
        "silent.mp4", silent_spec, "norm_000.mkv", 1920, 1080, 30.0, use_nvenc=False
    )
    joined = " ".join(cmd)
    assert "anullsrc=channel_layout=stereo:sample_rate=48000" in joined
    assert "setsar=1" in joined
    assert "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black" in joined
    assert "-map 0:v:0 -map 1:a:0 -shortest" in joined


def test_timeline_mapper_isolates_external_v1_segments():
    # V1 sequence: [Main 0..5s] + [External 0..8s] + [Main 10..15s]
    keep_segments = [(0.0, 5.0), (0.0, 8.0), (10.0, 15.0)]
    actual_durations = [5.0, 8.0, 5.0]
    external_mask = [False, True, False]

    # Transcript from main video (1..3s and 11..13s) must NOT duplicate inside External (0..8s)
    transcript = {
        "segments": [
            {"start": 1.0, "end": 3.0, "text": "Giris", "words": [{"word": "Giris", "start": 1.0, "end": 3.0}]},
            {"start": 11.0, "end": 13.0, "text": "Devam", "words": [{"word": "Devam", "start": 11.0, "end": 13.0}]},
        ]
    }
    mapped_t = TimelineMapper.remap_transcript(
        transcript, keep_segments, actual_durations=actual_durations, external_mask=external_mask
    )
    segs = mapped_t["segments"]
    assert len(segs) == 2
    assert segs[0]["start"] == 1.0 and segs[0]["end"] == 3.0
    # Second main segment (11..13) shifts by +5 (first main) +8 (external) = 13 + (11-10) = 14..16!
    assert segs[1]["start"] == 14.0 and segs[1]["end"] == 16.0

    # AnchorSeq overlay placed directly on external clip window (seq 6..10s) stays intact
    overlays = [
        {"id": "ov_ext", "anchorSeq": True, "seqTimestamp": 6.0, "seqDuration": 4.0, "timestamp": 5.0, "duration": 4.0},
        {"id": "ov_main", "timestamp": 11.0, "duration": 2.0},
    ]
    mapped_ov = TimelineMapper.remap_overlays(
        overlays, keep_segments, actual_durations=actual_durations, external_mask=external_mask
    )
    assert len(mapped_ov) == 2
    assert mapped_ov[0]["timestamp"] == 6.0 and mapped_ov[0]["duration"] == 4.0
    assert mapped_ov[1]["timestamp"] == 14.0 and mapped_ov[1]["duration"] == 2.0
