import React, { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { Top, useT } from './common.jsx';
import { Download, Smartphone } from 'lucide-react';

function endpoint(invite = false) {
  const u = new URL(invite ? '/' : '/orbit', location.origin);
  if (u.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(u.hostname)) u.hostname = 'localhost';
  return u;
}
export function InviteQR({ code, link }) {
  const t = useT();
  const { size, path } = useMemo(() => {
    const u = endpoint(!!code);
    if (code) {
      u.searchParams.set('mode', 'device');
      u.hash = 'pair=' + code;
    }
    const qr = qrcode(0, 'M');
    qr.addData(link || u.href);
    qr.make();
    const n = qr.getModuleCount(),
      d = [];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        if (qr.isDark(y, x)) d.push('M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z');
    return { path: d.join(''), size: n + 8 };
  }, [code, link]);
  return (
    <div className="pairQR">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        data-test="qr"
        width={size * 5}
        height={size * 5}
        viewBox={'0 0 ' + size + ' ' + size}
        role="img"
        aria-label={code ? t('一次性绑定二维码', 'One-time pairing QR code') : t('训练入口二维码', 'Training QR code')}
        shapeRendering="crispEdges"
      >
        <rect width={size} height={size} fill="#fff" />
        <path fill="#10131a" d={path} />
      </svg>
      <small>
        {!link && endpoint().hostname === 'localhost'
          ? t(
              '本机版扫码前，需先完成安卓 USB 端口转发。',
              'Local mode requires USB port forwarding on Android before scanning.',
            )
          : t('用安卓相机扫码，在 Chrome 中打开。', 'Scan with your Android camera and open in Chrome.')}
      </small>
    </div>
  );
}

// The public QR contains only the origin. Pairing is a separate, single-use invitation.
export function QRPage() {
  const t = useT();
  const save = () => {
    const svg = document.querySelector('.entryQR svg[data-test="qr"]').cloneNode(true);
    const pixels = svg.viewBox.baseVal.width * 24;
    svg.setAttribute('width', pixels);
    svg.setAttribute('height', pixels);
    const file = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = 'AnkleScope-training.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <div className="desktop">
      <Top />
      <main className="entryQR">
        <div>
          <h1>{t('扫码打开训练端', 'Scan to start training')}</h1>
          <p>{t('点「连接蓝牙」即可观看模拟训练。', 'Tap Connect BLE to start simulated training.')}</p>
          <InviteQR />
          <a className="entryUrl" href="/orbit">{endpoint().href}</a>
          <div className="entryActions">
            <a className="primary" href="/orbit"><Smartphone />{t('打开训练端', 'Open app')}</a>
            <button data-test="save-qr" className="outline" onClick={save}>
              <Download />{t('下载二维码', 'Save QR')}
            </button>
          </div>
          <p>{t('此码仅打开应用。要共享训练数据，请扫描康复师提供的一次性邀请码。',
            'This code opens the app. To share sessions, scan a separate invitation from your therapist.')}</p>
        </div>
      </main>
    </div>
  );
}
