import {WEB_CONTENT_PROFILE, webContentMapping, webEntrypointDirectory} from '../web-content-core.js';
import {playerUiText} from './ui-i18n.js';
import {prepareStudioDropSandbox} from './lesson-drop-sandbox.js';
import {rewriteImportedHtmlAssets} from '../package-passive-assets.js';

const decoder = new TextDecoder('utf-8', {fatal: true});

function cspFor(baseUrl = null) {
  if (!baseUrl) return "default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline' data: blob:; font-src data: blob:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";
  const origin = new URL(baseUrl, document.baseURI).origin;
  return `default-src 'none'; img-src ${origin} data: blob:; media-src ${origin} data: blob:; style-src ${origin} 'unsafe-inline'; font-src ${origin} data:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri ${origin}`;
}

// Reading defaults are only for unstyled, embedded prose. Never change the package.
const readingStyles = `
:where(body){
  max-width:68ch;margin:0 auto;padding:clamp(8px,2.4vw,24px);
  color:#233d58;background:#fff;font:400 clamp(1rem,1.8vw,1.125rem)/1.7 system-ui,sans-serif;
  overflow-wrap:anywhere
}
:where(h1,h2,h3,h4){color:#102f50;line-height:1.23;letter-spacing:-.025em;text-wrap:balance;margin:1.4em 0 .45em}
:where(body>h1:first-child){margin-top:0;font-size:clamp(1.7rem,4.6vw,2.5rem)}
:where(body>h1:first-child)::before{
  content:"";display:block;width:2.8rem;height:4px;margin-bottom:.6em;border-radius:4px;
  background:linear-gradient(90deg,#1963c9,#0b9996)
}
:where(p,ul,ol){margin:.6em 0 1em}
:where(ul,ol){padding-inline-start:1.45em}
:where(li+li){margin-block-start:.35em}
:where(li)::marker{color:#1760bf;font-weight:700}
:where(blockquote){margin:1.5em 0;padding:1em 1.25em;background:#edf8f7;border-inline-start:4px solid #09817f;border-radius:.3em .8em .8em .3em;color:#10494c}
:where(a){color:#1356ae;text-underline-offset:.18em}
:where(a:focus-visible){outline:2px solid #1356ae;outline-offset:3px}
:where(pre){overflow:auto;background:#edf4fc;padding:.8em;border-radius:.6em}
:where(table){border-collapse:collapse;max-width:100%}
:where(th,td){padding:.55em .7em;border:1px solid #c9daeb;text-align:start}
:where(th){background:#edf4fc}
:where(img,video,audio){max-width:100%}
:where(img,video):not([height]){height:auto}
`;

function prepareHtml(text, baseUrl = null, embedded = false) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'text/html');
  doc.querySelectorAll('base').forEach((node) => node.remove());
  const meta = doc.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = cspFor(baseUrl);
  doc.head.prepend(meta);
  if (embedded && !doc.querySelector('style, link[rel~="stylesheet"], [style], [class], [bgcolor], [background], [text], font, svg, canvas, script, [data-p2lrn]')) {
    const defaults = doc.createElement('style');
    defaults.textContent = readingStyles;
    doc.head.append(defaults);
  }
  if (baseUrl) {
    const base = doc.createElement('base');
    base.href = baseUrl;
    doc.head.insertBefore(base, meta.nextSibling);
  }
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function webEntrypointUrl(baseUrl, entrypoint) {
  const name = String(entrypoint ?? '').split('/').filter(Boolean).at(-1);
  if (!name) throw new Error('Web-content entrypoint has no file name.');
  const base = new URL(String(baseUrl));
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return new URL(encodeURIComponent(name), base).href;
}

export async function render({container, bytes, payload, representation, resolveResourceUrl}) {
  const media = String(representation.mediaType ?? '').split(';', 1)[0].trim().toLowerCase();
  const text = decoder.decode(bytes);
  if (media === 'text/plain') {
    const pre = document.createElement('pre');
    pre.className = 'p2lrn-plain-text';
    pre.textContent = text;
    container.append(pre);
    return {destroy() { container.replaceChildren(); }};
  }
  if (media === 'text/html') {
    let verifiedEntrypointUrl = null;
    if (representation.profile === WEB_CONTENT_PROFILE) {
      const mapping = webContentMapping(representation);
      if (mapping) {
        if (typeof resolveResourceUrl !== 'function') {
          const error = new Error('This web-content bundle requires a host virtual-resource bridge for relative assets.');
          error.code = 'P2LRN_VIRTUAL_RESOURCE_UNAVAILABLE';
          throw error;
        }
        const resolved = await resolveResourceUrl({
          kind: 'web-base',
          purpose: 'passive-html-assets',
          logicalPath: mapping.entrypoint,
          logicalDirectory: webEntrypointDirectory(mapping),
        });
        if (!resolved) {
          const error = new Error('The host did not provide a verified virtual URL for this web-content bundle.');
          error.code = 'P2LRN_VIRTUAL_RESOURCE_UNAVAILABLE';
          throw error;
        }
        verifiedEntrypointUrl = webEntrypointUrl(resolved.url, mapping.entrypoint);
      }
    }

    const bootstrap=new URL('./lesson-drop-bootstrap.js',import.meta.url);
    const allowedBootstrap=['http:','https:'].includes(bootstrap.protocol)?bootstrap.href:null;
    const iframe = document.createElement('iframe');
    iframe.className = 'p2lrn-html';
    iframe.title = playerUiText('Contenido HTML del paquete P2LRN');
    iframe.referrerPolicy = 'no-referrer';

    let importedAssets=null;
    if (!verifiedEntrypointUrl && representation.location?.type === 'package-member') {
      importedAssets=await rewriteImportedHtmlAssets({html:text, member:representation.location.member, nested:payload?.nested});
      if (importedAssets.missingAssets.length) console.warn('P2LRN imported HTML references files missing from its original package:', importedAssets.missingAssets);
    }

    // Resolve imported assets BEFORE sanitizing the trusted Studio drop lesson.
    const sourceHtml=importedAssets?.html ?? text;
    const dropSandbox=verifiedEntrypointUrl?null:
      prepareStudioDropSandbox(sourceHtml,{runtimeUrl:allowedBootstrap});
    iframe.setAttribute('sandbox',verifiedEntrypointUrl?'allow-same-origin':(dropSandbox?.interactive?'allow-scripts':''));
    if (verifiedEntrypointUrl) {
      // Navigate the sandboxed iframe inside the Service Worker scope instead of
      // using srcdoc + <base>. This lets the verified virtual-resource Service
      // Worker serve the HTML, CSS, images and other relative assets as one
      // coherent web bundle.
      iframe.src = verifiedEntrypointUrl;
    } else {
      iframe.srcdoc = dropSandbox?.html ?? prepareHtml(sourceHtml, null, representation.location?.type === 'embedded' && representation.profile !== WEB_CONTENT_PROFILE);
    }

    container.append(iframe);
    return {
      destroy() {
        iframe.removeAttribute('src');
        iframe.srcdoc = '';
        for (const url of importedAssets?.urls ?? []) URL.revokeObjectURL(url);
        container.replaceChildren();
      },
    };
  }
  throw new Error(playerUiText('Representación textual no soportada: ')+representation.mediaType);
}
