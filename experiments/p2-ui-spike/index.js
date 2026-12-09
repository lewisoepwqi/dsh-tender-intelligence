export const name = 'dsh-p2-ui-spike'
export const inject = ['webServer', 'connection']

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/api/tender-p2-spike',
    handler: async (req, res) => {
      const rejection = ctx.connection.requestRejection({ headers: req.headers })
      if (rejection) {
        res.writeHead(rejection, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: rejection === 401 ? 'unauthorized' : 'forbidden' }))
        return
      }
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, plugin: 'dsh-p2-ui-spike', authenticated: true }))
        return
      }
      if (req.method === 'POST') {
        if (req.headers['content-type'] !== 'application/json' || req.headers['x-dsh-tender-spike'] !== '1') {
          res.writeHead(400, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'json_and_spike_header_required' }))
          return
        }
        let body = ''
        for await (const chunk of req) body += chunk
        if (Buffer.byteLength(body) > 1024 * 1024) {
          res.writeHead(413, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'body_too_large' }))
          return
        }
        let value
        try { value = JSON.parse(body || '{}') } catch {
          res.writeHead(400, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: 'invalid_json' }))
          return
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, authenticated: true, received: value }))
        return
      }
      res.writeHead(405, { allow: 'GET, POST', 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }))
    },
  }), 'dsh-p2-ui-spike:authenticated-route')
}
