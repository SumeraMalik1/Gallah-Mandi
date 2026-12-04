import initSqlJs from 'sql.js';
import fs from 'node:fs';
import { ShopStore } from '../../electron/store';
import { startServer } from '../../electron/server';
(async () => {
  const SQL = await initSqlJs();
  fs.rmSync('/tmp/mk-lan', { recursive: true, force: true });
  const s = new ShopStore(SQL, '/tmp/mk-lan');
  s.call('demo.load', {}); s.call('settings.save', { lanPin: '2468', setupDone: true, shopName: 'Shop PC books' });
  startServer(s, process.argv[2] || 'dist', 7351, '127.0.0.1');
  console.log('listening');
})();
