window.sdOffers={
  "launch": {
    "group": "grow",
    "title": "Website & Business Launch",
    "unit": "per package",
    "USD": "$599",
    "INR": "₹49,999",
    "GBP": "£479",
    "EUR": "€549"
  },
  "seo": {
    "group": "grow",
    "title": "SEO & AI visibility",
    "unit": "per month",
    "USD": "$149",
    "INR": "₹11,999",
    "GBP": "£119",
    "EUR": "€139"
  },
  "ads": {
    "group": "grow",
    "title": "Performance marketing",
    "unit": "per month",
    "USD": "$199",
    "INR": "₹15,999",
    "GBP": "£159",
    "EUR": "€179"
  },
  "fix": {
    "group": "grow",
    "title": "One-time technical support",
    "unit": "per task",
    "USD": "$49",
    "INR": "₹3,999",
    "GBP": "£39",
    "EUR": "€45"
  },
  "maintenance": {
    "group": "grow",
    "title": "Monthly technical support",
    "unit": "per month",
    "USD": "$79",
    "INR": "₹6,399",
    "GBP": "£65",
    "EUR": "€75"
  },
  "care": {
    "group": "grow",
    "title": "Grow + Protect",
    "unit": "per month",
    "USD": "$199",
    "INR": "₹15,999",
    "GBP": "£159",
    "EUR": "€179"
  },
  "audit": {
    "group": "secure",
    "title": "Digital security audit",
    "unit": "one time",
    "USD": "$149",
    "INR": "₹11,999",
    "GBP": "£119",
    "EUR": "€139"
  },
  "email": {
    "group": "secure",
    "title": "Email & domain security",
    "unit": "per domain",
    "USD": "$99",
    "INR": "₹7,999",
    "GBP": "£79",
    "EUR": "€89"
  },
  "business": {
    "group": "secure",
    "title": "Business audit",
    "unit": "one time",
    "USD": "$399",
    "INR": "₹34,999",
    "GBP": "£319",
    "EUR": "€369"
  },
  "managed": {
    "group": "secure",
    "title": "Managed cyber hygiene",
    "unit": "per month",
    "USD": "$149",
    "INR": "₹9,999",
    "GBP": "£119",
    "EUR": "€139"
  }
};

// Fixed regional catalogue prices. Never convert an existing quotation.
window.sdCurrencies=['USD','GBP','EUR','INR'];
window.sdCurrency=(()=>{
  const requested=new URLSearchParams(location.search).get('currency');
  if(window.sdCurrencies.includes(requested))return requested;
  try {
    const saved=localStorage.getItem('sd-region');
    if(window.sdCurrencies.includes(saved))return saved;
  } catch {}
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if(/^Asia\/(Calcutta|Kolkata)$/.test(zone))return 'INR';
  if(/^Europe\/(London|Belfast|Guernsey|Jersey|Isle_of_Man)$/.test(zone))return 'GBP';
  if(/^(Europe\/|Atlantic\/(Canary|Madeira|Azores|Reykjavik|Faroe)|Asia\/(Nicosia|Famagusta))/.test(zone))return 'EUR';
  return 'USD';
})();
