// Legacy phone operations never grant access to a Customer's verified identity.
function protectedCustomer(data) {
  return Boolean(data && (data.authOwnerUid || data.authOwnerUids?.length || data.authIdentities || data.canonicalCustomerId || data.canonicalStatus === 'ALIAS'));
}
module.exports = {protectedCustomer};
