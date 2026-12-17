import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSession } from '../lib/session';
import { Button, Message } from './ui';

/** Runs outside authenticated routes so sign-out and account changes retire the old native pairing. */
export function WatchAccountSync() {
  const { session, ready } = useSession();
  const owner = session?.user.id ?? null;
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let current = true;
    void import('../lib/watch-native').then(module => current ? module.setWatchActiveOwner(owner) : undefined).then(() => { if (current) setError(false); }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [owner, ready, retry]);
  if (!error) return null;
  return <View style={{ padding: 16, gap: 8 }}><Message error text="The watch connection could not be secured for this account. Watch actions stay unavailable until retry succeeds."/><Button secondary title="Retry watch connection" onPress={() => setRetry(value => value + 1)}/></View>;
}
