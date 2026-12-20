// Pull embedded JPEG page scans out of a PDF without rendering it.
// CAQM order pages are scans stored as one DCTDecode image per page, in page order.
export function jpegs(pdf, max = 2) {
  const buf = Buffer.from(pdf), out = [];
  let at = 0;
  while (out.length < max) {
    const f = buf.indexOf("/DCTDecode", at);
    if (f < 0) break;
    const s = buf.indexOf("stream", f);
    let start = s + 6;
    if (buf[start] === 0x0d) start++;
    if (buf[start] === 0x0a) start++;
    const end = buf.indexOf("endstream", start);
    const img = buf.subarray(start, end);
    if (img[0] === 0xff && img[1] === 0xd8 && img.length > 20000) out.push(img);  // real page scans, not logos
    at = end;
  }
  return out;
}
