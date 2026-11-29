import { useEffect, useRef, useState } from "react";
import { requestPythonValidation } from "./pythonValidation";
import { readinessChecks, readinessFingerprint, type ReadinessInput } from "./readiness";

type Validation = { fingerprint: string; original_deviation: number; records: number; released_columns: string[] };
export function useRunReadiness(input: ReadinessInput) {
  const checks = readinessChecks(input), fingerprint = readinessFingerprint(input);
  const localReady = checks.every(check => check.passed);
  const [validated, setValidated] = useState<Validation | null>(null);
  const [validating, setValidating] = useState(false);
  const [failure, setFailure] = useState({ fingerprint: "", message: "" });
  const current = useRef(fingerprint), requestId = useRef(0);
  current.current = fingerprint;
  useEffect(() => () => { requestId.current++; }, []);
  const pythonReady = localReady && validated?.fingerprint === fingerprint;
  async function validate() {
    if (!localReady || validating) return;
    const id = ++requestId.current;
    setValidating(true); setFailure({ fingerprint, message: "" });
    try {
      const result = await requestPythonValidation(input);
      if (id !== requestId.current || current.current !== fingerprint) return;
      setValidated({ fingerprint, ...result });
    } catch (error) {
      if (id === requestId.current && current.current === fingerprint) {
        setValidated(null); setFailure({ fingerprint, message: error instanceof Error ? error.message : "Python validation failed." });
      }
    } finally { if (id === requestId.current) setValidating(false); }
  }
  return { checks, localReady, pythonReady, validating, validate, validation: pythonReady ? validated : null,
    validationError: failure.fingerprint === fingerprint ? failure.message : "" };
}
