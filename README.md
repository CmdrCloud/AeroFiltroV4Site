# Camera Capture Face Stylizer (Next.js on Vercel)

Use your camera to preview, **capture one photo**, then apply filters:
- **mosaic** (pixelation)
- **candy**, **rain_princess**, **the_scream**, **udnie**, **la_muse** (neural style transfer via Magenta + TF.js)

Everything runs **client-side** (privacy-friendly).

## Dev
```bash
npm i
npm run dev
```
Open http://localhost:3000, allow camera, click **Capture photo**, then **Process**.

## Deploy on Vercel
No server required — import the repo in Vercel and deploy.

## Style images
Place these files in `public/styles/`: `candy.jpg`, `rain_princess.jpg`, `the_scream.jpg`, `udnie.jpg`, `la_muse.jpg`.
