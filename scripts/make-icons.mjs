import sharp from 'sharp';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#1c2321"/>
<text x="256" y="368" font-size="330" text-anchor="middle" fill="#e9c46a" font-family="Segoe UI Symbol, DejaVu Sans">&#9822;</text></svg>`;
for (const size of [180, 192, 512]) await sharp(Buffer.from(svg)).resize(size).png().toFile(`public/icon-${size}.png`);
