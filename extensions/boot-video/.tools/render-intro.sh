#!/usr/bin/env bash
# Renders the Boot Video extension's default intro: an original ~6 s
# animation (a teal glow, a line of light, the wordmark) with a synthesized
# swell and chime. Needs ffmpeg with libx264 and drawtext.
set -euo pipefail
OUT="${1:-boot-console.mp4}"
FONT="${FONT:-/usr/share/fonts/liberation/LiberationSans-Bold.ttf}"
ffmpeg -hide_banner -loglevel error -y \
 -f lavfi -i "gradients=s=1280x720:r=30:d=6:type=radial:c0=0x0f6f72:c1=0x000000:x0=640:y0=360:x1=640:y1=0:nb_colors=2:speed=0" \
 -f lavfi -i "color=c=black@0.0:s=1280x40:r=30:d=6,format=rgba,geq=r=200:g=255:b=245:a='255*exp(-pow(Y-20,2)/5)*lt(abs(X-640),560*pow(min(1,max(0,(T-0.7)/1.3)),0.6))*sqrt(max(0,1-abs(X-640)/(560*pow(min(1,max(0,(T-0.7)/1.3)),0.6)+1)))'" \
 -f lavfi -i "color=c=black@0.0:s=1280x720:r=30:d=6,format=rgba,drawtext=fontfile=${FONT}:text='H E R O N I T E':fontsize=84:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2-20:alpha='min(1,max(0,(t-2.0)/0.9))'" \
 -f lavfi -i "aevalsrc='0.22*sin(2*PI*(45+25*t)*t)*min(1,t/1.6)':d=6:s=48000" \
 -f lavfi -i "aevalsrc='if(gte(t,2.0),0.16*(sin(2*PI*523.25*t)+sin(2*PI*659.25*t)+sin(2*PI*783.99*t)+0.6*sin(2*PI*1046.5*t))*exp(-(t-2.0)*1.1),0)':d=6:s=48000" \
 -f lavfi -i "anoisesrc=c=pink:a=0.12:d=6:r=48000" \
 -filter_complex "\
[0:v]format=rgba,fade=t=in:st=1.2:d=1.4[glow];\
[1:v]split[l1][l2];[l2]gblur=sigma=6[lb];[lb][l1]overlay[line];\
[2:v]split[t1][t2];[t2]gblur=sigma=14[tb];[tb][t1]overlay[text];\
[glow][line]overlay=0:410[g1];[g1][text]overlay[g2];\
[g2]vignette=PI/4,fade=t=out:st=4.9:d=1.1,format=yuv420p[v];\
[5:a]volume='if(between(t,0.6,2.0),(t-0.6)/1.4,if(between(t,2.0,2.5),(2.5-t)/0.5,0))':eval=frame,highpass=f=400,lowpass=f=3500[nz];\
[3:a][4:a][nz]amix=inputs=3:normalize=0,aecho=0.8:0.6:140|280:0.25|0.15,afade=t=in:st=0:d=0.3,afade=t=out:st=4.8:d=1.2,alimiter=limit=0.9[a]" \
 -map "[v]" -map "[a]" -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -c:a aac -b:a 128k -ac 2 \
 -movflags +faststart -map_metadata -1 -fflags +bitexact -t 6 "$OUT"
