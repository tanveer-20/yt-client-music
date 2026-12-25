import { useEffect } from 'react';
import { askToPlay, createRoom, joinRoom, leaveRoom, resumeRoom, startListening, usePartyStore } from './session';

/** The party this tab is in. It carries on when the component goes away. */
export function useParty(invite?: string | null) {
  const state = usePartyStore();

  useEffect(() => resumeRoom(invite), [invite]);

  return { ...state, connect: joinRoom, createRoom, leave: leaveRoom, startListening, askToPlay };
}
