import { useContext } from "react";
import { AuthCtx } from "./AuthCtx";

export function useAuth() {
  return useContext(AuthCtx);
}
