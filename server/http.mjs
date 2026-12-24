export function toRequest(event) {
  const headers = new Headers();
  for (const [name, values] of Object.entries(event.multiValueHeaders ?? {}))
    for (const value of values) headers.append(name, value);
  for (const [name, value] of Object.entries(event.headers ?? {}))
    if (value !== undefined && !headers.has(name)) headers.set(name, value);
  const hasBody = event.body && !['GET', 'HEAD'].includes(event.httpMethod);
  return new Request(event.rawUrl, {
    method: event.httpMethod,
    headers,
    body: hasBody ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8') : undefined
  });
}

export async function toLambdaResponse(response) {
  const headers = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  delete headers['set-cookie'];
  return {
    statusCode: response.status,
    headers,
    ...(cookies.length ? { multiValueHeaders: { 'Set-Cookie': cookies } } : {}),
    body: Buffer.from(await response.arrayBuffer()).toString('base64'),
    isBase64Encoded: true
  };
}
