import { FileWarning } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

// react-native-webview's class typings resolve to `never` props under React 19's types; this is
// the same component with its documented props.
type WebViewHandle = { injectJavaScript(script: string): void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;
import { env } from '../config/env';
import { authHeaders } from '../lib/api';
import { ApiError } from '../lib/api-error';
import { useScreenSecure } from '../lib/screen-secure';
import { Button } from './Button';
import { colors } from './theme';

// pdf.js draws the pages inside a web view. The file never touches the phone's storage, there is
// no download or share button, and screenshots are blocked while it's open.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build';

const PAGE_HTML = `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=4, user-scalable=yes">
<style>
  html, body { margin: 0; padding: 0; background: #E2E8F0; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  canvas { display: block; width: calc(100% - 16px); margin: 8px auto; background: #fff; box-shadow: 0 1px 3px rgba(15,23,42,.15); }
</style>
<script src="${PDFJS}/pdf.min.js"></script>
</head><body>
<script>
  var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  function show(base64) {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '${PDFJS}/pdf.worker.min.js';
      var raw = atob(base64), bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      pdfjsLib.getDocument({ data: bytes }).promise.then(function (pdf) {
        post({ type: 'pages', count: pdf.numPages });
        var width = document.body.clientWidth - 16, ratio = window.devicePixelRatio || 1;
        var next = function (n) {
          if (n > pdf.numPages) return post({ type: 'done' });
          pdf.getPage(n).then(function (page) {
            var base = page.getViewport({ scale: 1 });
            var viewport = page.getViewport({ scale: (width / base.width) * ratio });
            var canvas = document.createElement('canvas');
            canvas.width = viewport.width; canvas.height = viewport.height;
            document.body.appendChild(canvas);
            return page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
          }).then(function () { if (n === 1) post({ type: 'first' }); next(n + 1); })
            .catch(function (e) { post({ type: 'error', message: String(e) }); });
        };
        next(1);
      }).catch(function (e) { post({ type: 'error', message: String(e) }); });
    } catch (e) { post({ type: 'error', message: String(e) }); }
  }
  window.flpShow = show;
  post({ type: 'ready' });
</script>
</body></html>`;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Base64 for the web view (the file is handed over as text). Bit shifts are the encoding itself.
/* eslint-disable no-bitwise */
export function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const parts: string[] = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const n = (a << 16) | (b << 8) | c;
    chunk +=
      B64[(n >> 18) & 63]! +
      B64[(n >> 12) & 63]! +
      (i + 1 < bytes.length ? B64[(n >> 6) & 63]! : '=') +
      (i + 2 < bytes.length ? B64[n & 63]! : '=');
    if (chunk.length >= 0x8000) {
      parts.push(chunk);
      chunk = '';
    }
  }
  parts.push(chunk);
  return parts.join('');
}
/* eslint-enable no-bitwise */

async function loadDocument(lessonId: string): Promise<string> {
  const res = await fetch(`${env.apiUrl}/v1/lessons/${lessonId}/document`, { headers: await authHeaders() });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(res.status, body?.error?.code ?? 'HTTP_ERROR', body?.error?.message ?? 'This PDF could not be loaded.');
  }
  return toBase64(await res.arrayBuffer());
}

export function PdfViewer({ lessonId, style }: { lessonId: string; style?: StyleProp<ViewStyle> }) {
  useScreenSecure();
  const web = useRef<WebViewHandle>(null);
  const [data, setData] = useState<string | null>(null);
  const [pageReady, setPageReady] = useState(false);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadDocument(lessonId)
      .then(base64 => !cancelled && setData(base64))
      .catch(err => !cancelled && setError(err instanceof ApiError ? err.message : 'Check your internet and try again.'));
    return () => {
      cancelled = true;
    };
  }, [lessonId, attempt]);

  // Hand the file to the page once both are ready.
  useEffect(() => {
    if (data && pageReady) web.current?.injectJavaScript(`window.flpShow(${JSON.stringify(data)}); true;`);
  }, [data, pageReady]);

  const onMessage = useCallback((e: WebViewMessageEvent) => {
    const msg = JSON.parse(e.nativeEvent.data) as { type: string };
    if (msg.type === 'ready') setPageReady(true);
    if (msg.type === 'first') setShown(true);
    if (msg.type === 'error') setError("This PDF couldn't be shown.");
  }, []);

  const retry = () => {
    setError(null);
    setData(null);
    setShown(false);
    setPageReady(false);
    setAttempt(a => a + 1);
  };

  return (
    <View style={[styles.box, style]}>
      {error ? null : (
        <WebView
          key={attempt}
          ref={web}
          source={{ html: PAGE_HTML, baseUrl: 'https://flp.local/' }}
          originWhitelist={['https://*']}
          onMessage={onMessage}
          javaScriptEnabled
          // Nothing leaves the viewer: no new windows, no file access, no navigation away.
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowsLinkPreview={false}
          onShouldStartLoadWithRequest={(req: { url: string }) => req.url.startsWith('https://flp.local/') || req.url === 'about:blank'}
          setBuiltInZoomControls
          setDisplayZoomControls={false}
          textZoom={100}
          style={styles.web}
        />
      )}
      {!shown && !error ? (
        <View style={styles.overlay}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.overlayText}>Opening the PDF…</Text>
        </View>
      ) : null}
      {error ? (
        <View style={styles.overlay}>
          <FileWarning size={28} color={colors.danger} />
          <Text style={styles.overlayText}>{error}</Text>
          <Button title="Try again" size="sm" variant="secondary" onPress={retry} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: colors.border },
  web: { flex: 1, backgroundColor: colors.border },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: colors.background,
  },
  overlayText: { fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
});
