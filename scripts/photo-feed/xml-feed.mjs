// Parse an XML retailer product feed into the row shape the photo
// matcher already consumes ({ name, brand, ean, imageUrl, deepLink,
// price }), so a non-Awin programme with an XML feed (Notino via
// VIVnetworks is the target: its programme lists an XML feed, checked
// 16-18 Dec 2026) reuses the same matching, validation, provenance and
// review gates as the Awin CSV route instead of growing a second path.
//
// Two feed shapes are recognised, because both are what affiliate XML
// feeds actually use:
// - Heureka-style: <SHOP><SHOPITEM><PRODUCTNAME>…<MANUFACTURER>…
//   <EAN>…<IMGURL>…<URL>…<PRICE_VAT>…</SHOPITEM></SHOP>
// - Google Merchant RSS: <item><title>…<g:brand>…<g:gtin>…
//   <g:image_link>…<link>…<g:price>…</item>
//
// This module only parses. Whether a feed may be ingested at all is
// decided by the retailer config in feeds.example.json: the matcher
// refuses an XML feed whose programme image terms have not been
// captured there (licence + licenceUrl), so acceptance alone never
// silently becomes permission to use the images.

const ITEM_TAGS = ["SHOPITEM", "item", "product"];

const FIELD_CANDIDATES = {
  name: ["PRODUCTNAME", "PRODUCT", "title", "name"],
  brand: ["MANUFACTURER", "brand", "brand_name"],
  ean: ["EAN", "gtin", "gtin13", "barcode"],
  imageUrl: ["IMGURL", "image_link", "image_url", "imageUrl", "image"],
  deepLink: ["URL", "link", "deep_link", "product_url"],
  price: ["PRICE_VAT", "PRICE", "price", "sale_price"],
};

function decodeEntities(text) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&amp;/g, "&")
    .trim();
}

/** First value of any candidate element inside one item block, or "". */
function fieldValue(block, candidates) {
  for (const candidate of candidates) {
    // Optional namespace prefix (g:brand), attributes tolerated, and the
    // value must not contain a nested element of the same name.
    const pattern = new RegExp(
      `<(?:[A-Za-z0-9_-]+:)?${candidate}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?${candidate}>`,
      "i",
    );
    const match = block.match(pattern);
    if (match) return decodeEntities(match[1]);
  }
  return "";
}

/**
 * Map an XML feed to matcher rows. Returns [] when the text carries no
 * recognisable item elements, never a partial guess.
 */
export function parseFeedXml(text) {
  const source = String(text ?? "");
  for (const tag of ITEM_TAGS) {
    const blocks = [
      ...source.matchAll(
        new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gi"),
      ),
    ].map((match) => match[1]);
    if (!blocks.length) continue;
    return blocks.map((block) => ({
      name: fieldValue(block, FIELD_CANDIDATES.name),
      brand: fieldValue(block, FIELD_CANDIDATES.brand),
      ean: fieldValue(block, FIELD_CANDIDATES.ean),
      imageUrl: fieldValue(block, FIELD_CANDIDATES.imageUrl),
      deepLink: fieldValue(block, FIELD_CANDIDATES.deepLink),
      price: fieldValue(block, FIELD_CANDIDATES.price),
    }));
  }
  return [];
}
