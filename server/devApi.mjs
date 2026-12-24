import { loadEnv } from 'vite';

export function devApi() {
  return {
    name: 'puremon-dev-api',
    apply: 'serve',
    configureServer(server) {
      Object.assign(process.env, loadEnv(server.config.mode, server.config.root, ''));
      if (!process.env.DATABASE_URL) return;
      server.middlewares.use(async (request, response, next) => {
        if (!/^\/(api|images)\//.test(request.url)) return next();
        try {
          const { handler } = await import('../netlify/functions/api.mjs');
          const chunks = [];
          for await (const chunk of request) chunks.push(chunk);
          const result = await handler({
            httpMethod: request.method,
            rawUrl: `http://${request.headers.host}${request.url}`,
            headers: request.headers,
            body: Buffer.concat(chunks).toString('base64'),
            isBase64Encoded: true
          });
          response.writeHead(result.statusCode, { ...result.headers, ...result.multiValueHeaders });
          response.end(Buffer.from(result.body, 'base64'));
        } catch (error) {
          next(error);
        }
      });
    }
  };
}
