// Maintainer codemod for explicit UI sinks only; never rewrites query/payload values.
const fs=require('fs'),ts=require('typescript'),path=require('path');
const files=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else if(p.endsWith('.tsx'))files.push(p);}}walk('src/app/admin');
files.push(...fs.readdirSync('src/components').filter(p=>/^admin.*\.tsx$/.test(p)).map(p=>'src/components/'+p),'src/components/backup-media-preview.tsx','src/components/pdf-progress.tsx','src/components/media-info.tsx','src/app/dashboard/page.tsx');
const attrs=new Set(['title','sub','tag','label','placeholder','aria-label','alt']);const variables=/^(?:err|error|msg|message|notice|status|progressText|stage|text|label|hint|detail|summary|smtpIssue|smtpResult|loadError|syncInfo|diagnosticsError|avatarMsg|aiStatus|dbError|w|h|sub|role)$/;
for(const p of [...new Set(files)]){
 let code=fs.readFileSync(p,'utf8');const source=ts.createSourceFile(p,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),edits=[];const done=new Set();
 function edit(n){const start=n.getStart(source),end=n.end;if(done.has(start))return;done.add(start);edits.push({start,end,text:'adminText('+code.slice(start,end)+')'});}
 const translated=n=>ts.isCallExpression(n)&&/^(?:adminText|translateAdmin)$/.test(n.expression.getText(source));
 function ui(n){if(translated(n))return;if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)||ts.isTemplateExpression(n)){if(/[A-Za-z\u0d80-\u0dff]/.test(n.getText(source)))edit(n);return;}if(ts.isConditionalExpression(n)){ui(n.whenTrue);ui(n.whenFalse);return;}if(ts.isBinaryExpression(n)&&[ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken,ts.SyntaxKind.AmpersandAmpersandToken].includes(n.operatorToken.kind)){if(n.operatorToken.kind!==ts.SyntaxKind.AmpersandAmpersandToken)ui(n.left);ui(n.right);return;}if(ts.isParenthesizedExpression(n)){ui(n.expression);return;}if(ts.isIdentifier(n)&&variables.test(n.text)){edit(n);return;}if(ts.isCallExpression(n)&&n.expression.getText(source)==='String'&&n.arguments[0]&&/\.(?:status|role)$/.test(n.arguments[0].getText(source))){edit(n);return;}if(ts.isPropertyAccessExpression(n)&&/^(?:status|role)$/.test(n.name.text)){edit(n);return;}}
 function visit(n){
  if(ts.isJsxText(n)){const text=n.text.replace(/\s+/g," ").trim();if(/[A-Za-z\u0d80-\u0dff]/.test(text))edits.push({start:n.getStart(source),end:n.end,text:"<AdminText source={"+JSON.stringify(text)+"} />"});}
  if(ts.isJsxExpression(n)&&n.expression){const parent=n.parent;if(ts.isJsxAttribute(parent)){if(attrs.has(parent.name.getText(source)))ui(n.expression);}else if(!ts.isJsxSpreadAttribute(parent))ui(n.expression);}
  if(ts.isCallExpression(n)&&/^(?:window\.)?(?:alert|confirm|prompt)$/.test(n.expression.getText(source))&&n.arguments[0]&&!translated(n.arguments[0]))edit(n.arguments[0]);
  ts.forEachChild(n,visit);
 }
 visit(source);if(!edits.length)continue;
 edits.sort((a,b)=>b.start-a.start);let boundary=Infinity;for(const e of edits){if(e.end>boundary)continue;code=code.slice(0,e.start)+e.text+code.slice(e.end);boundary=e.start;}
 // Existing locale hooks in components/pages are reused. Missing component-level hooks
 // are inserted only into functions whose own body contains a newly-added UI sink.
 const next=ts.createSourceFile(p,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),hooks=[];
 function hook(n){if((ts.isFunctionDeclaration(n)||ts.isFunctionExpression(n)||ts.isArrowFunction(n))&&n.body&&ts.isBlock(n.body)){
  const body=code.slice(n.body.getStart(next),n.body.end);const name=n.name?.getText(next)||'';
  if(body.includes('adminText(')&&!body.includes('text: adminText')&&!body.includes('text:adminText')&&(/^[A-Z]/.test(name)||/^use[A-Z]/.test(name)))hooks.push(n.body.getStart(next)+1);
 }ts.forEachChild(n,hook);}hook(next);
 for(const at of hooks.sort((a,b)=>b-a))code=code.slice(0,at)+'\n  const { text: adminText } = useAdminLocale();'+code.slice(at);
 if(!code.includes('from "@/lib/admin-locale"')&&!code.includes("from '@/lib/admin-locale'")){code='"use client";\nimport { AdminText, useAdminLocale } from "@/lib/admin-locale";\n'+code;}
 if(!/import \{[^}]*\bAdminText\b[^}]*\} from [\"']@\/lib\/admin-locale/.test(code))code=code.replace(/import \{([^}]+)\} from ([\"']@\/lib\/admin-locale[\"']);/, 'import { AdminText, $1} from $2;');
 fs.writeFileSync(p,code);console.log(p+': '+edits.length+' explicit UI expressions');
}
