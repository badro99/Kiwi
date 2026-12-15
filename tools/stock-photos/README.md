# Stock photos

The 200 product pictures in `assets/stock-photos/` (256 px WebP, transparent)
show on the till's « Stock en photos » screen (`assets/caisse/stock-pictures.js`,
switch `features.stockPictures` in God mode) and in the supplier order PDF.

They were drawn as 8 sheets of 25 (5 x 5 grid, transparent 1024 px PNG) with
Codex image generation, then cut out with plain PIL:

```bash
export STOCK_WORK=/some/scratch/dir
sh tools/stock-photos/gen.sh            # sheets.json -> st1.png .. st8.png in $STOCK_WORK
cd "$STOCK_WORK" && /usr/bin/python3 /path/to/repo/tools/stock-photos/slice.py
cp out/*.webp /path/to/repo/assets/stock-photos/
```

`sheets.json` lists every sheet's 25 `[key, description]` pairs in grid order.
A key is the file name and the id the matcher returns.

To add a picture: add its key to a family in `W` in `assets/stock-pics.js`
(the words an owner would type, `~` for a weak word, `a+b` for two words in any
order), drop `<key>.webp` here, and run `node tools/stock-pics-test.mjs`. It
fails on a key without a file or a file without a key. Bump the `?v=` in
`src()` when you replace an existing picture.
