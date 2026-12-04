// The database stays empty. IndexedDB serializes readwrite transactions that
// cover the same object store, including transactions from different tabs.
export const GUARD_DB = 'sable-ridge.night-clerk.coordination.v1';
const STORE = 'exclusive';

export function withDatabaseGuard(factory,criticalSection) {
  return new Promise((resolve,reject)=>{
    let abandoned=false;
    const open=factory.open(GUARD_DB,1);
    open.onblocked=()=>{
      abandoned=true;
      reject(new Error('A different connection blocks the coordination database.'));
    };
    open.onerror=()=>reject(open.error || new Error('Cannot open the coordination database.'));
    open.onupgradeneeded=()=>{
      if(abandoned) {
        open.transaction.abort();
        return;
      }
      if(!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
    };
    open.onsuccess=()=>{
      const database=open.result;
      database.onversionchange=()=>database.close();
      if(abandoned) {
        database.close();
        return;
      }
      let transaction;
      try {
        transaction=database.transaction(STORE,'readwrite');
        // Reading an absent key keeps the exclusive transaction open while its
        // success callback performs the synchronous read / merge / write.
        const fence=transaction.objectStore(STORE).get(0);
        let result;
        let finished=false;
        let failure;
        fence.onsuccess=()=>{
          try {
            result=criticalSection();
            finished=true;
          } catch(error) {
            failure=error;
            transaction.abort();
          }
        };
        const finish=()=>{
          database.close();
          // A localStorage write made while this transaction owned the guard
          // has already occurred, even if IndexedDB subsequently aborts.
          if(finished) resolve(result);
          else reject(failure || transaction.error || new Error('The coordination transaction did not run.'));
        };
        transaction.oncomplete=finish;
        transaction.onabort=finish;
      } catch(error) {
        database.close();
        reject(error);
      }
    };
  });
}
