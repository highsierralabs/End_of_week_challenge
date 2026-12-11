import {test} from 'node:test';import assert from 'node:assert/strict';import {xmlText} from '../../src/press-credits/index.ts';
test('detached plates preserve Unicode and reject XML-illegal margin characters',()=>{
 assert.equal(xmlText('🐂<a>&"\'\u0001\uD800\uFFFF\n'), '🐂&lt;a&gt;&amp;&quot;&apos;\n');
});
