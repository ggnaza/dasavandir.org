/**
 * Read a JSON reply from an admin API call. If the server answered with something else
 * (an error page, a timeout, a sign-in page), return a readable error instead of
 * "Unexpected token '<' … is not valid JSON".
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readResponse(res: Response): Promise<{ error?: string } & Record<string, any>> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 401 || res.redirected) return { error: "Your session expired — please refresh the page and sign in again." };
    if (res.status === 504 || res.status === 408) return { error: "The server took too long to answer. Please try again." };
    return { error: `The server had a problem (code ${res.status}). Please refresh the page and try again.` };
  }
}
