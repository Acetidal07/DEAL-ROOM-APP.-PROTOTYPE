import { publicPage, salePages } from '../lib/public-page.mjs';
import { publicDiscounts } from '../lib/public-discounts.mjs';

export default async function discounts(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Use GET.' });
  }
  const store = new URL(req.url, 'https://dealroom.local').searchParams.get('store') || 'Temu';
  const source = salePages.find(page => page.retailer.toLowerCase() === store.toLowerCase());
  if (!source) return res.status(400).json({ error: 'Choose Temu, AliExpress, Jumia or SHEIN.' });
  try {
    const page = await publicPage(source);
    const products = publicDiscounts(source, page);
    res.setHeader('Cache-Control', 'public, s-maxage=300');
    return res.status(200).json({ store: source.retailer, checkedAt: page.checkedAt, count: products.length, products });
  } catch (error) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ store: source.retailer, error: error.message });
  }
}
