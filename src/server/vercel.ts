import { createClient } from '@libsql/client/http';
import { waitUntil } from '@vercel/functions';
import { connect } from './env';
import { createApp } from './node';

const { env } = connect(process.env, createClient);

// Vercel gives half a second's notice before it stops a server.
process.on('SIGTERM', () => env.ROOMS.shutdown());

export default createApp(env, { proxied: true, waitUntil });
