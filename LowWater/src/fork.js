import { paintLandscape } from './landscape.js';
import { routeNames } from './story.js';

const previews = {
  orchard: {
    hint: 'Climb the garden steps.',
    crop: {x:57,y:123,width:554,height:242},
  },
  slipway: {
    hint: 'Follow the launch rails.',
    crop: {x:148,y:206,width:512,height:224},
  },
};
const printed = new WeakMap();
const WIDTH=600, HEIGHT=262;

function destinationPrint(doc,route) {
  let cached=printed.get(doc);
  if(!cached) { cached=new Map(); printed.set(doc,cached); }
  let plate=cached.get(route);
  if(plate) return plate;
  const whole=doc.createElement('canvas');
  whole.width=750;whole.height=480;
  const ctx=whole.getContext('2d');
  if (!ctx) return null;
  paintLandscape(ctx,whole.width,whole.height,{scene:route,tide:.19,time:0,reducedMotion:true});
  plate=doc.createElement('canvas');
  plate.width=WIDTH;plate.height=HEIGHT;
  const ink=plate.getContext('2d');
  if (!ink) return null;
  const crop=previews[route].crop;
  ink.drawImage(whole,crop.x,crop.y,crop.width,crop.height,0,0,WIDTH,HEIGHT);
  cached.set(route,plate);
  return plate;
}

/** Decorate an existing choice without replacing its native button or listener.
 * @param {HTMLButtonElement} button
 * @param {string} route
 */
export function decorateRouteChoice(button,route) {
  if(!Object.hasOwn(previews,route)) return;
  const doc=button.ownerDocument;
  const title=routeNames[route],hint=previews[route].hint;
  const art=destinationPrint(doc,route);
  const label=doc.createElement('span');label.className='route-title';
  const arrow=doc.createElement('span');arrow.className='route-arrow';
  arrow.setAttribute('aria-hidden','true');
  label.append(title,arrow);
  const sub=doc.createElement('span');sub.className='route-hint';sub.textContent=hint;
  button.classList.add('route-option');
  button.setAttribute('aria-label',title);
  let card=button.parentElement;
  if(!card?.classList.contains('route-card')) {
    card=doc.createElement('div');card.className='route-card';
    button.before(card);
  }
  sub.id='route-hint-'+route;
  button.setAttribute('aria-describedby',sub.id);
  button.replaceChildren();
  if(art) {
    const image=doc.createElement('canvas');
    image.width=WIDTH;image.height=HEIGHT;image.className='route-print';
    image.setAttribute('aria-hidden','true');
    image.getContext('2d')?.drawImage(art,0,0);
    button.append(image);
  }
  button.append(label);
  card.replaceChildren(button,sub);
}
