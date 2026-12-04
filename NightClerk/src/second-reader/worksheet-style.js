import {portableTraceStyle} from '../logbook/trace-figure.js';

export const worksheetStyle=`
${portableTraceStyle}
*{box-sizing:border-box} body{max-width:54rem;margin:auto;padding:clamp(16px,4vw,48px);color:#1e373b;background:#f8f6ed;font:16px/1.5 system-ui,sans-serif}
h1,h2,h3,h4,p,dl,figure{margin:0 0 .65rem} h1,h2,h3,h4,legend{font-family:Georgia,serif;line-height:1.17}
h1{font-size:clamp(2.2rem,6vw,3.9rem);letter-spacing:-.045em} h2{font-size:1.85rem;margin-top:1.1rem} h3{font-size:1.45rem;margin-top:1.4rem} h4{font-size:1.15rem;margin:0}
a{color:#245952;text-underline-offset:.16em} a:focus-visible,input:focus-visible,textarea:focus-visible,[tabindex="-1"]:focus-visible{outline:3px solid #a44424;outline-offset:3px}
.stamp,small,time,.instrument,.back,.paper-receipt{font:600 .82rem/1.5 ui-monospace,monospace}.stamp{text-transform:uppercase;letter-spacing:.06em}.stamp span{white-space:nowrap}
.cover,article,#receipt{border-top:3px double #53736a;padding-top:1rem}.cover,.paper{margin-bottom:1.25rem}
dt{font-weight:700;margin-top:.6rem}dt small{margin-left:.4rem}dd{margin:0}nav ol{padding-left:1.6rem}nav a,.back{display:inline-block;padding:.35rem 0}
article{margin:2rem 0;scroll-margin:1rem}article h2{margin-top:0}.instrument{margin:.2rem 0 .55rem;color:#465d54}.paper{border-top:1px solid #b2bcb1;padding:.7rem 0}
figure svg{width:100%;display:block;height:auto}figcaption,.peaks{font-size:.88rem}.peaks{padding-left:1.3rem;margin:.4rem 0}
table{border-collapse:collapse;width:100%;font-size:.88rem;overflow-wrap:anywhere;margin:.6rem 0}caption{font-weight:650;text-align:left}td,th{padding:.35rem;text-align:left;vertical-align:top;border-bottom:1px solid #bcc6bb}
thead th{background:#e6ebe1}fieldset{border:1px solid #879d8a;margin:1.4rem 0 .5rem;padding:.5rem .8rem}legend{font-weight:700;padding:0 .35rem}
fieldset label{min-height:44px;display:inline-flex;gap:.45rem;align-items:center;margin-right:1rem;cursor:pointer}input{accent-color:#315950}
.print-box,.print-id,.cover-receipt,.pencil-copy{display:none}.paper-receipt{line-height:2}.paper-receipt b{white-space:nowrap}textarea{display:block;width:100%;font:1rem/1.5 ui-monospace,monospace;padding:.5rem}
[hidden]{display:none!important}
@media screen and (forced-colors:active){body,thead th{background:Canvas;color:CanvasText}.instrument{color:CanvasText}a{color:LinkText}}
@page{margin:12mm}
@media print{body{background:white;color:black;font-size:10pt;max-width:none;padding:0}article{break-before:page;margin:0}article header,figure,fieldset,tr{break-inside:avoid}h2,h3,h4,caption,legend{break-after:avoid}thead{display:table-header-group}
.samples,.back,nav>a,#receipt label,#receipt [role=status],fieldset input{display:none!important}fieldset label{min-height:0;color:black}.print-box{display:inline-block;width:3.5mm;height:3.5mm;border:.3mm solid currentColor;font-size:0}.pencil-copy{display:block;margin-top:3mm;font:9pt Georgia,serif}.pencil-copy div{height:6mm;border-bottom:.2mm solid #789087}
a{color:inherit}#receipt{break-inside:avoid}article{padding-top:3mm}table{font-size:9pt;margin:.3rem 0}td,th{padding:2pt 4pt}.paper{padding:.38rem 0;margin-bottom:.6rem}.signing-paper{break-inside:avoid}.cover-receipt{display:block}#receipt{display:none}.print-id{display:inline;font:normal 9pt ui-monospace,monospace}.signing-paper fieldset{margin:.55rem 0 0}.instrument{margin:.15rem 0 .3rem}}
`;
