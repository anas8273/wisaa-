export function teacherAccessExpiration(teacher, legacy) {
 return `COALESCE((SELECT paid_account.expires_at FROM classroom_access paid_account WHERE paid_account.email='teacher:'||${teacher}.id),${legacy}.expires_at)`;
}
