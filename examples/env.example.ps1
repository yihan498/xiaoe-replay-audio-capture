# Version note v01: placeholder configuration only; replace values locally and do not commit env.local.ps1.

$env:CHROME_CDP_URL = "http://localhost:9222"
$env:COURSE_URL = "https://example.xiaoecloud.com/path/to/your/course"
$env:COURSE_NAME = "your-course-name"
$env:PART_LABEL = "PART.1 Your Part Name"

$env:JOB_ROOT = "jobs\course-audio-YYYYMMDD-v01"
$env:CATALOG_DIR = "$env:JOB_ROOT\api-part"
$env:CATALOG_JSON = "$env:CATALOG_DIR\catalog.json"
$env:AUDIO_DIR = "$env:JOB_ROOT\part-audio"
$env:MEDIA_DIR = "$env:JOB_ROOT\media-cache"

