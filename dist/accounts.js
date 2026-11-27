let accountUser = null;
let accountRevision = 0;
let confirmedState = null;
let accountEpoch = 0;
let pendingSaves = Promise.resolve();
let clientId = null;
let sdkPromise;
const accountUpdates = typeof BroadcastChannel === 'function' ? new BroadcastChannel('dealroom-accounts') : null;

async function accountRequest(path='', method='GET', data) {
  const response = await fetch('/api/account'+path,{method,credentials:'same-origin',cache:'no-store',
    headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('The account server is unavailable.');
  const result = await response.json();
  if (!response.ok) throw Object.assign(Error(result.error || 'Please try again.'),{status:response.status});
  return result;
}

function useAccount(result) {
  accountEpoch++;
  accountUser = result.user;
  accountRevision = result.revision || 0;
  confirmedState = accountUser ? validateState(result.state) : null;
  state = confirmedState || readGuestState();
  const button = $('#profile');
  button.textContent = accountUser ? 'Account' : 'Sign in';
  button.setAttribute('aria-label',accountUser?'Open your account':'Sign in or open guest profile');
  counts();
  render();
  if (filters.view==='lists') renderLists();
}

function saveAccountState(next) {
  const epoch = accountEpoch, id = accountUser.id;
  state = next;
  counts();
  pendingSaves = pendingSaves.then(async () => {
    if (epoch !== accountEpoch) return;
    try {
      const result = await accountRequest('/state','PUT',{account:id,revision:accountRevision,state:next});
      if (epoch === accountEpoch) {accountRevision=result.revision;confirmedState=next;}
    } catch (error) {
      if (epoch !== accountEpoch) return;
      accountEpoch++;
      if (error.status===401 || error.status===409) {
        try {useAccount(await accountRequest());} catch {useAccount({user:null});}
        dialog.close();
      } else {
        state=confirmedState;counts();render();
        if(filters.view==='lists') renderLists();
      }
      toast('Changes could not be saved. '+error.message);
    }
  });
}

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!sdkPromise) sdkPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';script.async=true;
    script.onload=resolve;
    script.onerror=()=>{script.remove();sdkPromise=null;reject(Error('Google sign-in could not load. Reopen your profile to try again.'));};
    document.head.append(script);
  });
  return sdkPromise;
}

async function showAccountControls() {
  const area=$('#account-controls');
  if(!area)return;
  const status=message=>{if(area.isConnected)area.textContent=message;};
  if (accountUser) {
    const email=document.createElement('p');email.className='dialog-note';email.textContent=accountUser.email;
    const out=document.createElement('button');out.className='outline-button';out.textContent='Sign out';
    out.onclick=async()=>{
      out.disabled=true;
      try {
        await pendingSaves;
        await accountRequest('/logout','POST',{});
        window.google?.accounts?.id.disableAutoSelect();
        useAccount({user:null});accountUpdates?.postMessage('session');dialog.close();toast('Signed out.');
      } catch(error){toast(error.message);out.disabled=false;}
    };
    area.replaceChildren(email,out);
    return;
  }
  status('Loading sign-in…');
  try {
    const config=await accountRequest();
    if(!area.isConnected)return;
    if(config.user){useAccount(config);profile();return;}
    clientId=config.clientId;
    if(!clientId){status('Google sign-in is awaiting setup. You can browse and save deals as a guest.');return;}
    if(location.hostname==='127.0.0.1'){
      const address=new URL(location.href);address.hostname='localhost';
      const link=document.createElement('a');link.className='outline-button';
      link.href=address.href;link.textContent='Open sign-in on localhost';
      area.replaceChildren(link);return;
    }
    const [, challenge]=await Promise.all([loadGoogle(),accountRequest('/challenge','POST',{})]);
    if(!area.isConnected)return;
    google.accounts.id.initialize({client_id:clientId,nonce:challenge.nonce,auto_select:false,
      callback:async({credential})=>{
        if(!area.isConnected)return;
        status('Signing in…');
        try {
          const result=await accountRequest('/google','POST',{credential});
          useAccount(result);accountUpdates?.postMessage('session');profile();toast('Signed in.');
        } catch(error){status(error.message+' Reopen your profile to try again.');}
      }});
    area.replaceChildren();
    google.accounts.id.renderButton(area,{theme:'outline',size:'large',text:'signin_with'});
  } catch(error){status(error.message);}
}

async function restoreAccount() {
  try {
    const result=await accountRequest();
    if(result.user || accountUser) useAccount(result);
  } catch { /* Guest shopping remains available when the account service is offline. */ }
}
if(accountUpdates)accountUpdates.onmessage=async()=>{await pendingSaves;dialog.close();await restoreAccount();};
void restoreAccount();
