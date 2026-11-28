// Browsers may dispatch a plain Event (without message) when a Worker script
// cannot start. Never turn that failure into an empty, invisible UI error.
export function workerErrorMessage(error) {
 const message=typeof error==='string'?error:error?.message;
 if(typeof message==='string'&&message.trim())return message;
 if(error?.type==='messageerror')return '后台任务结果无法读取（Worker 数据传输失败）。请重新运行。';
 return '后台任务启动或执行失败，浏览器未提供详细原因。请刷新页面重试，并检查浏览器是否允许本站运行 Worker。';
}
