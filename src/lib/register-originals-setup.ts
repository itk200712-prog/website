// No schema is bundled here. Owner-reviewed SQL is extracted from the protected server response.
export function registerOriginalSetupMissing(error:unknown):boolean{
 if(!error||typeof error!=='object')return false;
 const e=error as {code?:string;message?:string};
 return ['42703','42P01','PGRST204','PGRST205'].includes(e.code??'')||/original_(?:file_(?:url|name|size)|sha256).*(?:does not exist|schema cache|not found)/i.test(e.message??'');
}
export function extractRegisterOriginalSetup(schema:string):string{
 const start=schema.indexOf('-- PRIVATE REGISTER ORIGINALS');
 const end=schema.indexOf('create table if not exists public.data_imports',start);
 const storage=schema.indexOf('-- Private workbook storage:');
 const storageEnd=schema.indexOf('-- system settings\n',storage);
 if(start<0||end<=start||storage<0||storageEnd<=storage)throw new Error('Canonical register setup block unavailable');
 const columns=schema.slice(start,end).trim();
 const policies=schema.slice(storage,storageEnd).replace(/-- -+\s*$/,'').trim();
 return '-- Private original Excel/CSV upload setup. Run manually as database owner.\n-- No register rows are deleted. Existing login accounts are unchanged.\nbegin;\n'+columns+'\n\n'+policies+"\nnotify pgrst, 'reload schema';\ncommit;\n";
}
