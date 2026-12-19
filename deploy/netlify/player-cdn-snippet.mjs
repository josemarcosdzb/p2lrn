const urlMarker='__P2LRN_PINNED_PLAYER_URL__';
const integrityMarker='__P2LRN_PINNED_PLAYER_SRI__';
const requiredPages=new Set([
  'index.html','en/index.html',
  'docs/cdn/index.html','en/docs/cdn/index.html',
  'docs/cdn/analytics/index.html','en/docs/cdn/analytics/index.html',
  'docs/desarrolladores/primeros-pasos/index.html','en/docs/developers/quickstart/index.html',
]);

export function renderPinnedPlayerSnippet(html,{pageRelative,url,integrity}){
  const urls=html.split(urlMarker).length-1;
  const hashes=html.split(integrityMarker).length-1;
  if(urls===0&&hashes===0&&!requiredPages.has(pageRelative))return html;
  const snippet='&lt;script src="'+urlMarker+'" integrity="'+integrityMarker+
    '" crossorigin="anonymous" referrerpolicy="no-referrer"&gt;&lt;/script&gt;';
  if(urls!==1||hashes!==1||!html.includes(snippet))
    throw new Error('Missing, duplicate or unpaired Player CDN URL/SRI in '+pageRelative);
  return html.replace(urlMarker,url).replace(integrityMarker,integrity);
}
