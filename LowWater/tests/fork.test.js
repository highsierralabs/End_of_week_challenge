import test from 'node:test';
import assert from 'node:assert/strict';
import {decorateRouteChoice} from '../src/fork.js';

function buttonFixture() {
  const doc={createElement(tag) {
    const attrs={};
    return {
      tag,ownerDocument:doc,children:[],classList:Object.assign(new Set(),{contains(key){return this.has(key);}}),
      before(card){card.parentElement=this.parentElement;this.parentElement=card;card.classList.add(card.className);},
      setAttribute(key,value){attrs[key]=value;},
      getAttribute(key){return attrs[key];},
      append(...children){this.children.push(...children);},
      replaceChildren(...children){this.children=children;},
      getContext(){return null;},
    };
  }};
  const node=doc.createElement('button');
  // The fixture deliberately denies a drawing context to exercise the text path.
  node.classList.add('choose');
  return node;
}

for(const [id,name] of [['orchard','Orchard stair'],['slipway','Old slipway']]) {
  test('the '+name+' choice keeps its name and remains legible without a drawing context',()=>{
    const button=buttonFixture();
    const action=()=>id;
    button.onclick=action;
    decorateRouteChoice(button,id);
    assert.equal(button.getAttribute('aria-label'),name);
    assert.equal(button.children[0].children[0],name);
    const caption=button.parentElement.children[1];
    assert.equal(caption.id,button.getAttribute('aria-describedby'));
    assert.ok(caption.textContent.length>0);
    assert.doesNotMatch(caption.textContent,/school|ferr[yim]|pear|swallow/i);
    assert.equal(button.onclick,action);
    assert.ok(button.classList.has('choose'));
    decorateRouteChoice(button,id);
    assert.equal(button.children.length,1);
    assert.equal(button.parentElement.children.length,2);
  });
}
test('unknown destinations leave the existing control intact',()=>{
  const button=buttonFixture();
  button.append('Continue');
  decorateRouteChoice(button,'cover');
  assert.deepEqual(button.children,['Continue']);
  assert.equal(button.getAttribute('aria-label'),undefined);
});
