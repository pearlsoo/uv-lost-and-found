import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function removeUserFiles(admin: SupabaseClient, userId: string) {
  const buckets = ["avatars", "post-photos"];
  const pathsByBucket = new Map<string, string[]>();

  for (const bucket of buckets) {
    const paths: string[] = [];
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const { data, error } = await admin.storage.from(bucket).list(userId, {
        limit: pageSize,
        offset,
      });
      if (error) throw new Error(`Unable to list ${bucket} files: ${error.message}`);
      const files = data ?? [];
      paths.push(...files.filter((file) => Boolean(file.id)).map((file) => `${userId}/${file.name}`));
      if (files.length < pageSize) break;
      offset += files.length;
    }
    pathsByBucket.set(bucket, paths);
  }

  for (const [bucket, paths] of pathsByBucket) {
    for (let start = 0; start < paths.length; start += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(start, start + 100));
      if (error) throw new Error(`Unable to remove ${bucket} files: ${error.message}`);
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authorization = req.headers.get("Authorization") ?? "";

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: callerData } = await caller.auth.getUser();
  if (!callerData.user) return jsonResponse({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "A valid JSON request body is required" }, 400);
  }

  const action = body.action;
  const admin = createClient(supabaseUrl, serviceRoleKey);

  if (action === "request_account_deletion") {
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!reason || reason.length > 1000 || !password) {
      return jsonResponse({ error: "A reason and current password are required" }, 400);
    }
    if (!callerData.user.email) {
      return jsonResponse({ error: "This account has no email address to verify" }, 400);
    }

    const verifier = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: verification, error: verificationError } = await verifier.auth.signInWithPassword({
      email: callerData.user.email,
      password,
    });
    if (verificationError || verification.user?.id !== callerData.user.id) {
      return jsonResponse({ error: "The password you entered is incorrect" }, 401);
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id,deleted_at")
      .eq("id", callerData.user.id)
      .maybeSingle();
    if (profileError) return jsonResponse({ error: profileError.message }, 400);
    if (!profile || profile.deleted_at) {
      return jsonResponse({ error: "This account is already deleted or no longer exists" }, 409);
    }
    const { data: targetAdmin, error: targetAdminError } = await admin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", callerData.user.id)
      .maybeSingle();
    if (targetAdminError) return jsonResponse({ error: targetAdminError.message }, 400);
    if (targetAdmin) return jsonResponse({ error: "The designated admin account cannot be deleted" }, 403);

    const { data: existingRequest, error: existingRequestError } = await admin
      .from("account_deletion_requests")
      .select("id")
      .eq("user_id", callerData.user.id)
      .eq("status", "PENDING")
      .maybeSingle();
    if (existingRequestError) return jsonResponse({ error: existingRequestError.message }, 400);
    if (existingRequest) {
      return jsonResponse({ error: "You already have a pending account deletion request" }, 409);
    }

    const { data: deletionRequest, error: requestError } = await admin
      .from("account_deletion_requests")
      .insert({
        user_id: callerData.user.id,
        reason,
        status: "PENDING",
      })
      .select("id")
      .single();
    if (requestError) {
      return jsonResponse(
        { error: requestError.code === "23505" ? "You already have a pending account deletion request" : requestError.message },
        requestError.code === "23505" ? 409 : 400,
      );
    }
    return jsonResponse({
      ok: true,
      requestId: deletionRequest.id,
      message: "Your account deletion request was submitted for admin review.",
    });
  }

  const { data: adminRows, error: adminError } = await caller
    .from("admin_users")
    .select("user_id")
    .eq("user_id", callerData.user.id)
    .limit(1);
  if (adminError || !adminRows?.length) {
    return jsonResponse({ error: "Admin privileges required" }, 403);
  }

  if (action === "deny_deletion_request") {
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!requestId) return jsonResponse({ error: "Account deletion request ID is required" }, 400);
    if (!reason || reason.length > 1000) {
      return jsonResponse({ error: "The denial reason must be between 1 and 1000 characters" }, 400);
    }

    const { error } = await admin.rpc("deny_account_deletion_request", {
      p_request_id: requestId,
      p_reviewed_by: callerData.user.id,
      p_reviewed_reason: reason,
    });
    if (error) {
      const isNoLongerPending = error.message.includes("Pending account deletion request not found");
      return jsonResponse(
        { error: isNoLongerPending ? "This account deletion request is no longer pending" : error.message },
        isNoLongerPending ? 409 : 400,
      );
    }
    return jsonResponse({ ok: true });
  }

  if (action === "approve_deletion_request") {
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    if (!requestId) return jsonResponse({ error: "Account deletion request ID is required" }, 400);
    const { data: deletionRequest, error: requestError } = await admin
      .from("account_deletion_requests")
      .select("id,user_id")
      .eq("id", requestId)
      .eq("status", "PENDING")
      .maybeSingle();
    if (requestError) return jsonResponse({ error: requestError.message }, 400);
    if (!deletionRequest) return jsonResponse({ error: "This account deletion request is no longer pending" }, 409);

    const { error: approvalError } = await admin.rpc("approve_account_deletion_request", {
      p_request_id: requestId,
      p_reviewed_by: callerData.user.id,
    });
    if (approvalError) return jsonResponse({ error: approvalError.message }, 400);

    const warnings: string[] = [];
    const { error: banError } = await admin.auth.admin.updateUserById(deletionRequest.user_id, {
      ban_duration: "876000h",
    });
    if (banError) warnings.push(`Auth sign-in blocking failed: ${banError.message}`);
    try {
      await removeUserFiles(admin, deletionRequest.user_id);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Uploaded files could not be removed.");
    }
    return jsonResponse({ ok: true, deletionWarning: warnings.join(" ") });
  }

  if (action === "reset_password") {
    const userId = typeof body.userId === "string" ? body.userId : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!userId || password.length < 8) {
      return jsonResponse({ error: "A valid user ID and 8-character password are required" }, 400);
    }
    const { data: target, error: targetError } = await admin
      .from("profiles")
      .select("deleted_at")
      .eq("id", userId)
      .maybeSingle();
    if (targetError) return jsonResponse({ error: targetError.message }, 400);
    if (!target || target.deleted_at) return jsonResponse({ error: "Deleted account passwords cannot be reset" }, 409);

    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
    });
    if (error) return jsonResponse({ error: error.message }, 400);
    return jsonResponse({ ok: true });
  }

  if (action === "soft_delete_user") {
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (!userId || typeof body.reason !== "string") {
      return jsonResponse({ error: "User ID and deletion reason are required" }, 400);
    }
    const reason = body.reason.trim();
    if (!reason || reason.length > 1000) {
      return jsonResponse({ error: "The deletion reason must be between 1 and 1000 characters" }, 400);
    }
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id,deleted_at")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) return jsonResponse({ error: profileError.message }, 400);
    if (!profile || profile.deleted_at) return jsonResponse({ error: "Account is already deleted or no longer exists" }, 409);
    const { data: targetAdmin, error: targetAdminError } = await admin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (targetAdminError) return jsonResponse({ error: targetAdminError.message }, 400);
    if (targetAdmin) return jsonResponse({ error: "The designated admin account cannot be deleted" }, 403);

    const { error: deleteError } = await admin.rpc("soft_delete_account", {
      p_user_id: userId,
      p_deleted_by: callerData.user.id,
      p_source: "ADMIN",
      p_reason: reason,
    });
    if (deleteError) return jsonResponse({ error: deleteError.message }, 400);

    const warnings: string[] = [];
    const { error: banError } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: "876000h",
    });
    if (banError) warnings.push(`Auth sign-in blocking failed: ${banError.message}`);
    try {
      await removeUserFiles(admin, userId);
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "Uploaded files could not be removed.");
    }
    return jsonResponse({ ok: true, deletionWarning: warnings.join(" ") });
  }

  return jsonResponse({ error: "Unknown action" }, 400);
});
