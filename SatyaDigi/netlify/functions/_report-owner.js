const {getBearerToken,verifyPortalToken}=require('./_portal-auth');
async function identity(sql,event) {
  const secret=process.env.CLIENT_PORTAL_JWT_SECRET;
  const token=getBearerToken(event);
  const user=secret && token && verifyPortalToken(token,secret);
  if(!user) return null;
  if(user.email)return user.email.trim().toLowerCase();
  if(!user.uid)return null;
  const portal=require('./_db').getDb('DSA_DATABASE_URL');
  const [row]=await portal`SELECT lower(email) AS email FROM dsa_portal_users WHERE id=${user.uid} AND status <> 'disabled' AND token_version=${user.ver||1}`;
  return row?.email;
}
module.exports={identity};
