import { useState, useCallback } from 'react';

export const useNotify = () => {
  const [notif, setNotif] = useState(null);
  const notify = useCallback((msg, type = 'info') => {
    setNotif({ msg, type });
    setTimeout(() => setNotif(null), 3500);
  }, []);
  const NotifComponent = notif ? <div className={`notif ${notif.type}`}>{notif.msg}</div> : null;
  return { notify, NotifComponent };
};
