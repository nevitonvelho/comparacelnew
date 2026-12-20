// Amazon links only need the product code and this site's associate tag: no page reading involved.
globalThis.comprarJogoGetAmazonAffiliateLink = async function (productUrl, tag = 'comparacel06-20') {
 const url=new URL(productUrl);
 const asin=url.protocol==='https:' && ['amazon.com.br','www.amazon.com.br'].includes(url.hostname) ? url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1].toUpperCase() : null;
 if(!asin)throw new Error('Abra a página individual do produto da Amazon.');
 return `https://www.amazon.com.br/dp/${asin}?tag=${tag || 'comparacel06-20'}`;
};
