const i={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",lsquo:"‘",rsquo:"’",ldquo:"“",rdquo:"”",ndash:"–",mdash:"—",hellip:"…"},s=/<\/?[a-z][^>]*>|<!--|&(?:#\d+|#x[0-9a-f]+|[a-z]+);/i;function o(t){return t.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi,(n,e)=>{if(e[0]==="#"){const a=e[1]==="x"||e[1]==="X",r=parseInt(e.slice(a?2:1),a?16:10);return r>0&&r<=1114111?String.fromCodePoint(r):n}return i[e.toLowerCase()]??n})}function l(t){if(!s.test(t))return t;const n=t.replace(/<!--[\s\S]*?-->/g,"").replace(/<br\s*\/?>/gi,`
`).replace(/<\/(?:p|div|h[1-6]|li|blockquote|section|article)\s*>/gi,`

`).replace(/<\/?[a-z][^>]*>/gi,"");return o(n)}function c(t){return l((t||"").replace(/\r\n?/g,`
`)).split(/\n[ \t ]*\n/).map(n=>n.trim()).filter(Boolean)}function u(t){return s.test(t||"")?c(t).join(`

`):t}export{u as c,c as t};
