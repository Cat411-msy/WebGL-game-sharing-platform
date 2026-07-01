import { RefObject, useCallback, useEffect, useState } from 'react';
import { playSessionAPI } from '../api';
import { PlaySessionStatus } from '../types';

interface Options {
  gameId: number;
  enabled: boolean;
  iframeLoaded: boolean;
  iframeRef: RefObject<HTMLIFrameElement>;
  playUrl: string;
}

export const usePlaySession = ({
  gameId,
  enabled,
  iframeLoaded,
  iframeRef,
  playUrl,
}: Options) => {
  const [status, setStatus] = useState<PlaySessionStatus | null>(null);
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);

  const start = useCallback(async () => {
    if (!enabled) return;
    setConnecting(true);
    setError('');
    try {
      setStatus((await playSessionAPI.start(gameId)).data);
    } catch (requestError: any) {
      setError(requestError?.response?.data?.error || '无法创建试玩会话');
    } finally {
      setConnecting(false);
    }
  }, [enabled, gameId]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      setStatus((await playSessionAPI.getStatus(gameId)).data);
    } catch {
      // A missing session is expected before the first explicit play.
    }
  }, [enabled, gameId]);

  const completeLegacy = useCallback(async () => {
    if (!status?.id) return;
    setStatus((await playSessionAPI.completeLegacy(status.id)).data);
  }, [status?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!status?.id || status.status !== 'active' || !iframeLoaded) return;
    const send = async () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus() || !navigator.onLine) return;
      try {
        setStatus((await playSessionAPI.heartbeat(status.id)).data);
        setError('');
      } catch (requestError: any) {
        setError(requestError?.response?.data?.error || '连接中断，试玩计时已暂停');
      }
    };
    const timer = window.setInterval(send, 5000);
    return () => window.clearInterval(timer);
  }, [iframeLoaded, status?.id, status?.status]);

  useEffect(() => {
    if (!status?.id || !playUrl) return;
    const expectedOrigin = new URL(playUrl, window.location.href).origin;
    const onMessage = async (event: MessageEvent) => {
      if (
        event.source !== iframeRef.current?.contentWindow
        || event.origin !== expectedOrigin
        || event.data?.type !== 'game-review:completed'
        || event.data?.version !== 1
      ) return;
      try {
        setStatus((await playSessionAPI.completeEvent(status.id)).data);
      } catch (requestError: any) {
        setError(requestError?.response?.data?.error || '完成事件尚未满足评分条件');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [iframeRef, playUrl, status?.id]);

  return { status, error, connecting, start, refresh, completeLegacy };
};
