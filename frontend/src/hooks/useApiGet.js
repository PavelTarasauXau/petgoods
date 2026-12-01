import { useEffect, useState } from "react";
import { requestJson } from "../api/client";

export function useApiGet(path) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!path) return;

    const controller = new AbortController();
    const { signal } = controller;
    requestJson(path, { signal })
      .then((data) => {
        if (!signal.aborted) setResult({ path, attempt, data });
      })
      .catch((error) => {
        if (!signal.aborted) setResult({ path, attempt, error });
      });

    return () => controller.abort();
  }, [path, attempt]);

  const current =
    result && result.path === path && result.attempt === attempt ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}
