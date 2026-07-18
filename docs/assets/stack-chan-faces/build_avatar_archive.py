#!/usr/bin/env python3
"""Build layered AvatarSet archive for load_avatar_set from 14 PNGs.

Deployed copy lives at /opt/stackchan-mcp-gw/build_avatar_archive.py on the VPS.
Frame order/format must match firmware avatar_set.h:
  faces x6 (idle,happy,thinking,sad,surprised,embarrassed)
  + eyes x3 (open,half,closed) + mouths x5 (closed,half,open,e,u),
  each 160x120 RGB565 little-endian (38400 B), total 537600 B.
Packing mirrors firmware/scripts/avatar_convert/convert_avatars.py.
"""
import sys
from pathlib import Path
from PIL import Image

ORDER = ["idle","happy","thinking","sad","surprised","embarrassed",
         "eyes_open","eyes_half","eyes_closed",
         "mouth_closed","mouth_half","mouth_open","mouth_e","mouth_u"]
W,H = 160,120

def rgb565(im):
    im = im.convert("RGB").resize((W,H), Image.LANCZOS)
    px = im.tobytes(); out = bytearray(len(px)//3*2); j=0
    for i in range(0,len(px),3):
        r,g,b = px[i],px[i+1],px[i+2]
        v = ((r & 0xF8)<<8)|((g & 0xFC)<<3)|(b>>3)
        out[j]=v & 0xFF; out[j+1]=(v>>8)&0xFF; j+=2
    return bytes(out)

def main():
    src = Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/".stackchan"/"avatar"
    dst = Path(sys.argv[2]) if len(sys.argv)>2 else src/"xiaobao_layered.bin"
    blob = b""
    for stem in ORDER:
        p = src/f"{stem}.png"
        if not p.exists(): sys.exit(f"missing: {p}")
        blob += rgb565(Image.open(p))
    assert len(blob)==537600, f"size {len(blob)} != 537600"
    dst.write_bytes(blob)
    print(f"OK {dst} {len(blob)} bytes")

if __name__=="__main__": main()
