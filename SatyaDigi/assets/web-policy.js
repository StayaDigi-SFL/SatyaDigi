// Shared by the offline text tools and the server scanner. No URL is fetched here.
const webPolicy = (() => {
  function headers(fields, secure = true) {
    const transport = String(fields['strict-transport-security'] || '').trim();
    const ages = transport.split(';').map(v=>v.trim()).filter(v=>/^max-age\b/i.test(v));
    const age = ages.length === 1 && ages[0].match(/^max-age\s*=\s*(?:"(\d+)"|(\d+))$/i);
    const seconds = age && Number(age[1] || age[2]);
    const hsts = secure && Number.isSafeInteger(seconds) && seconds > 0 && !transport.includes(',');
    const transportText = !secure ? 'HSTS requires a secure response.' :
      hsts ? 'Positive max-age declared · '+seconds+' seconds' :
      seconds === 0 ? 'HSTS disabled by max-age=0.' :
      transport ? 'No single valid positive max-age found.' : 'No HSTS header supplied.';

    // Conservative observations only. Multiple enforced policies intersect.
    const csp = String(fields['content-security-policy'] || '').trim();
    const policies = csp.split(',').map(policy=>{
      const map = new Map();
      for (const item of policy.split(';')) {
        const [directive,...values] = item.trim().toLowerCase().split(/\s+/);
        if (directive && !map.has(directive)) map.set(directive,values);
      }
      return map;
    });
    const broad = v => ['*','http:','https:','data:','blob:','http://*','https://*'].includes(v);
    const restrictive = values => values?.length && values.every(v=>!broad(v) &&
      (/^'(self|none)'$/.test(v) || /^(https:\/\/)?(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?\/?$/.test(v)));
    const ancestors = policies.filter(p=>p.has('frame-ancestors'));
    const framing = ancestors.length ? ancestors.some(p=>restrictive(p.get('frame-ancestors'))) :
      /^(deny|sameorigin)$/i.test(String(fields['x-frame-options']||'').trim());
    const nosniff = /^nosniff$/i.test(String(fields['x-content-type-options']||'').trim());
    const limited = p => {
      const scripts = p.get('script-src') ?? p.get('default-src');
      if (!scripts?.length) return false;
      const acceptable = source => restrictive([source]) || /^'(?:nonce-|sha(?:256|384|512)-)[a-z0-9+/_=-]+'$/.test(source);
      const trusted = source => /^'(?:nonce-|sha(?:256|384|512)-)[a-z0-9+/_=-]+'$/.test(source);
      // With 'strict-dynamic' and a nonce or hash, browsers ignore host, scheme and inline fallbacks.
      const strict = list => list.includes("'strict-dynamic'") && list.some(trusted) && !list.includes("'unsafe-eval'");
      return [scripts,p.get('script-src-elem'),p.get('script-src-attr')].filter(Boolean)
        .every(list=>list.length && (strict(list) || list.every(acceptable)));
    };
    const constrained = Boolean(csp) && policies.length===1 && limited(policies[0]);
    const cspText = !csp ? 'No enforcing header supplied.' :
      constrained ? 'Restricted script sources detected. Review allowed origins in context.' :
      policies.length>1 ? 'Multiple policies need a combined review.' :
      'Review script sources. The policy is broad, incomplete or needs manual interpretation.';
    return {hsts,transportText,framing,nosniff,constrained,cspText,hasCsp:Boolean(csp)};
  }

  // Organisation and the LocalBusiness subtypes small businesses commonly declare.
  const businessTypes = ['Organization','LocalBusiness','ProfessionalService','Corporation','OnlineBusiness','OnlineStore',
    'NGO','EducationalOrganization','School','MedicalOrganization','MedicalBusiness','MedicalClinic','Dentist','Physician',
    'Optician','Pharmacy','Hospital','VeterinaryCare','FoodEstablishment','Restaurant','CafeOrCoffeeShop','Bakery',
    'BarOrPub','FastFoodRestaurant','LodgingBusiness','Hotel','Resort','Store','ClothingStore','ElectronicsStore',
    'FurnitureStore','GroceryStore','HardwareStore','JewelryStore','AutomotiveBusiness','AutoRepair','AutoDealer',
    'HealthAndBeautyBusiness','BeautySalon','HairSalon','DaySpa','ExerciseGym','SportsActivityLocation',
    'HomeAndConstructionBusiness','Electrician','Plumber','GeneralContractor','RoofingContractor','LegalService',
    'Attorney','Notary','FinancialService','AccountingService','InsuranceAgency','BankOrCreditUnion','RealEstateAgent',
    'TravelAgency','ChildCare','DryCleaningOrLaundry','EmploymentAgency','EntertainmentBusiness','Library'];

  function schema(documents) {
    const pending = [...documents];
    const types = new Set();
    let sameAs = false;
    while (pending.length) {
      const node = pending.pop();
      if (!node || typeof node!=='object') continue;
      if (Array.isArray(node)) {
        for (const child of node) pending.push(child);
        continue;
      }
      const declared = [].concat(node['@type'] || []).filter(t=>typeof t==='string' && t.trim());
      for (const type of declared) types.add(type.trim().replace(/^https?:\/\/schema\.org\//i,''));
      if (declared.length) {
        for (const ref of [].concat(node.sameAs || [])) {
          const value = typeof ref==='string' ? ref : ref?.['@id'];
          if (typeof value!=='string' || !/^https?:\/\//i.test(value)) continue;
          try { if (new URL(value).hostname) sameAs=true; } catch {}
        }
      }
      for(const [key,child] of Object.entries(node))
        if(key!=='@context' && child && typeof child==='object') pending.push(child);
    }
    return {
      typed:types.size>0, sameAs,
      organisation:businessTypes.some(t=>types.has(t)),
      rich:['FAQPage','Service','Product','Article','HowTo'].some(t=>types.has(t))
    };
  }
  return {headers,schema};
})();
if(typeof module!=='undefined') module.exports=webPolicy;
