import { useGetMe, getGetMeQueryKey } from "@workspace/api-client-react";

/**
 * Wraps GET /me for session-cookie auth. A 401 simply means "not logged in" —
 * we never retry those, so `isError` reliably signals "signed out" once loading finishes.
 */
export function useCurrentUser() {
  const query = useGetMe({
    query: {
      queryKey: getGetMeQueryKey(),
      retry: false,
      refetchOnWindowFocus: false,
    },
  });

  return {
    ...query,
    user: query.data,
    isSignedOut: query.isError,
  };
}
