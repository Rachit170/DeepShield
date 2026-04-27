#!/usr/bin/env python3
"""
Run this once to generate placeholder icons for the extension.
You can replace them with proper PNG icons later.
"""

import os

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    print("Installing Pillow...")
    os.system("pip install Pillow --break-system-packages -q")
    from PIL import Image, ImageDraw

os.makedirs("icons", exist_ok=True)

def make_icon(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Background rounded square
    margin = size // 8
    draw.rounded_rectangle(
        [margin, margin, size - margin, size - margin],
        radius=size // 5,
        fill=(15, 17, 30, 255)
    )

    # Gradient-like accent border
    draw.rounded_rectangle(
        [margin, margin, size - margin, size - margin],
        radius=size // 5,
        outline=(79, 110, 247, 200),
        width=max(1, size // 20)
    )

    # Shield emoji approximation — just draw a simple shield shape
    cx, cy = size // 2, size // 2
    r = size // 3

    # Simple circle representing shield
    draw.ellipse(
        [cx - r, cy - r, cx + r, cy + r],
        fill=(79, 110, 247, 180)
    )

    # Inner dot
    ri = r // 3
    draw.ellipse(
        [cx - ri, cy - ri, cx + ri, cy + ri],
        fill=(255, 255, 255, 220)
    )

    img.save(f"icons/icon{size}.png", "PNG")
    print(f"  Created icons/icon{size}.png")

print("Generating icons...")
for s in [16, 48, 128]:
    make_icon(s)

print("Done! Icons saved to icons/")
print("\nYou can replace these with custom PNG icons anytime.")
