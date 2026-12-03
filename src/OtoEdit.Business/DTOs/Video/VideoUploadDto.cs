using Microsoft.AspNetCore.Http;

namespace OtoEdit.Business.DTOs.Video;

public class VideoUploadDto
{
    public IFormFile File { get; set; } = default!;
    public bool AutoJumpcut { get; set; } = true;
    public bool AutoRetake { get; set; } = true;
    public bool AutoBroll { get; set; } = true;
    public bool AutoSubtitles { get; set; } = true;
    public bool? AudioEnhancementEnabled { get; set; }
    public bool? GestureCommandsEnabled { get; set; }
    public bool AutoDirectorEnabled { get; set; } = false;
    public bool DirectToEditor { get; set; } = false;
}

public class VideoPartUploadResultDto
{
    public string PartKey { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
}

public class MergeVideosAndStartDto
{
    public List<string> OrderedPartKeys { get; set; } = new();
    public string FileName { get; set; } = "merged_video.mp4";
    public long TotalSizeBytes { get; set; }
    public bool AutoJumpcut { get; set; } = true;
    public bool AutoRetake { get; set; } = true;
    public bool AutoBroll { get; set; } = true;
    public bool AutoSubtitles { get; set; } = true;
    public bool? AudioEnhancementEnabled { get; set; }
    public bool? GestureCommandsEnabled { get; set; }
    public bool AutoDirectorEnabled { get; set; } = false;
    public bool DirectToEditor { get; set; } = false;
}
