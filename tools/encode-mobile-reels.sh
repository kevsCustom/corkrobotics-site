#!/bin/sh
set -eu
cd "$(dirname "$0")/../assets/media/corkbot"
for reel in bloom hello pacific dimensions grip-specs; do
  case "$reel" in
    dimensions) width=800; height=480 ;;
    grip-specs) width=800; height=640 ;;
    *) width=784; height=560 ;;
  esac
  ffmpeg -hide_banner -loglevel error -y -i "$reel.mp4" -an -vf "scale=$width:$height:flags=lanczos,setsar=1" \
    -c:v libx264 -profile:v high -level:v 3.1 -pix_fmt yuv420p -preset slow -threads 4 -refs 3 \
    -crf 21 -g 45 -maxrate 2900k -bufsize 4300k -movflags +faststart "$reel-mobile.mp4"
done
