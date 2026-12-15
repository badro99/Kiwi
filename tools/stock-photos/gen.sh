#!/bin/zsh
D=${STOCK_WORK:?set STOCK_WORK to a scratch folder}; cp "$(dirname "$0")/sheets.json" $D/; s=$1; cd $D
list=$(python3 -c "import json;d=json.load(open('sheets.json'))['$s'];print('; '.join(f'{i+1} {x[1]}' for i,x in enumerate(d)))")
codex exec --skip-git-repo-check -s workspace-write -C "$D" "Use your image generation tool with a TRANSPARENT background (PNG with alpha) to create one square 1024x1024 image and save it as $s.png in the current directory. Confirm with: python3 -c \"from PIL import Image; im=Image.open('$s.png'); print(im.mode, im.size)\".

Image: a 5x5 grid of twenty-five product photographs cut out as icons for a restaurant stock ordering app (the cook taps the picture to order it from the supplier). Each product is isolated on full transparency, centred in its own cell with even padding, never touching or overlapping another product, all at the same visual size and the same three-quarter front camera angle, soft studio light from the top left, realistic premium product photography, natural colours. Absolutely no text, no letters, no logos, no brand names, no labels with writing, no shadow outside the product. Cells left to right, top to bottom, five per row: $list." < /dev/null > $D/$s.log 2>&1
echo "$s done: $(ls -la $D/$s.png 2>/dev/null | awk '{print $5}')"
