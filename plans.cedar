// Only the creating browser can manage a plan or view it while private.
permit(principal, action in [Action::"read", Action::"share", Action::"revoke", Action::"delete"], resource)
when { resource.owner == principal };

// A valid, revocable link gives read access only.
permit(principal, action == Action::"read", resource)
when { context.validLink };
