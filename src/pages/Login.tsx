import { useMsal } from "@azure/msal-react";
import { loginRequest } from "@/lib/msalConfig";
import { useUser } from "@/lib/userContext";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AlertCircle, Copy, ExternalLink } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useState } from "react";
// Cache-bust: v17 — simplified SP data column detection

const Login = () => {
  const { instance, inProgress } = useMsal();
  const { error, isLoading } = useUser();
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      // loginRedirect navigates away from the page; no popup needed.
      await instance.loginRedirect(loginRequest);
    } catch (e: any) {
      console.error("Login error:", e);
      setLoginError(
        e?.errorMessage || e?.message || "Sign-in failed. Please try again.",
      );
      setIsLoggingIn(false);
    }
  };

  const displayError = loginError || error;

  // If MSAL is handling a redirect or still starting up, show a loading state
  // to prevent the login form from flashing and causing a redirect loop.
  if (inProgress !== "none") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm font-medium text-muted-foreground">
            {inProgress === "handleRedirect"
              ? "Completing sign in..."
              : "Loading..."}
          </p>
        </div>
      </div>
    );
  }

  const copyError = () => {
    if (displayError) {
      navigator.clipboard.writeText(displayError);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm shadow-sm border-border bg-card rounded-lg">
        <CardHeader className="flex flex-col space-y-1.5 p-6 text-center pb-2">
          <div className="flex justify-center mb-6">
            <img
              src="https://vibe.filesafe.space/1781204997029787642/assets/7cdc7dc9-7c74-4d0a-bc2e-f0bdaa11fb76.png"
              alt="CACTS Counseling Logo"
              className="h-16 w-auto object-contain"
            />
          </div>
          <CardTitle className="tracking-tight text-xl font-bold">
            Login Required
          </CardTitle>
          <CardDescription className="text-muted-foreground text-sm mt-1">
            Please sign in with your CACTS Counseling Microsoft account to
            access your scorecard.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 pt-0 flex flex-col gap-4 mt-4">
          {displayError && (
            <Alert variant="destructive" className="flex flex-col space-y-2">
              <div className="flex items-start">
                <AlertCircle className="h-4 w-4 mt-0.5 mr-2 shrink-0" />
                <div>
                  <AlertTitle>Sign-In Error</AlertTitle>
                  <AlertDescription className="break-words text-sm mt-1">
                    {displayError}
                  </AlertDescription>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyError}
                  className="flex-1 bg-destructive/10 hover:bg-destructive/20 border-destructive/20 text-destructive"
                >
                  <Copy className="h-4 w-4 mr-2" />
                  Copy Error
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(window.location.href, "_blank")}
                  className="flex-1"
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Open in New Tab
                </Button>
              </div>
            </Alert>
          )}

          <Button
            className="w-full h-10 text-sm font-medium transition-opacity"
            onClick={handleLogin}
            disabled={isLoggingIn || isLoading}
          >
            {isLoggingIn || isLoading
              ? "Signing in..."
              : "Sign in with Microsoft"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default Login;
