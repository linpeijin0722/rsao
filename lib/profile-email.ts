export function profileEmail(value:unknown){
 if(value===undefined||value===null)return null;
 if(typeof value!=='string')throw Error('請確認信箱格式');
 const email=value.trim();if(!email)return null;
 if(email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))throw Error('請確認信箱格式');
 return email;
}
