import type { NetlifyFunction, UserLoginEvent, UserSignupEvent, UserValidateEvent } from "@netlify/functions";
import { eq } from "drizzle-orm";
import { db, teamMembers } from "../../db/index.ts";

/**
 * Only the owner (OWNER_EMAIL) and people the owner/admins added in "Echipă"
 * may create an account or log in. Everyone else is rejected by Identity itself;
 * the API enforces the same rule on every request.
 */
async function isAllowed(email: string | undefined): Promise<boolean> {
  const e = (email ?? "").trim().toLowerCase();
  if (!e) return false;
  const owner = (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
  if (owner && e === owner) return true;
  const [row] = await db.select({ id: teamMembers.id }).from(teamMembers).where(eq(teamMembers.email, e)).limit(1);
  return Boolean(row);
}

const guard = async (event: UserValidateEvent | UserSignupEvent | UserLoginEvent) => {
  if (!(await isAllowed(event.user.email))) return event.deny();
  return undefined;
};

export default {
  userValidate: guard,
  userSignup: guard,
  userLogin: guard,
} satisfies NetlifyFunction;
