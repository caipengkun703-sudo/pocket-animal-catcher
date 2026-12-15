function proofTable(panel) {
  const {proof,steps,doublePicks}=pair
  panel.innerHTML='<h3>五槽通关路径</h3><p>全程不用道具、广告或救援。队列从左至右为第 1–4 列，金底为绑定双选。占用按本步选入后、吸附前计。</p><p>共 '+steps+' 步，双选 '+doublePicks+' 次。</p><table><thead><tr><th>步</th><th>选列</th><th>占用</th><th>消除</th><th>剩余</th></tr></thead><tbody>'
    +proof.map(([columns,peak,removed,left],i)=>'<tr'+(columns.length===2?' class="pair"':'')+'><td>'+(i+1)+'</td><td>'+columns.join('+')+'</td><td>'+peak+'/5</td><td>'+removed+'</td><td>'+left+'</td></tr>').join('')
    +'</tbody></table>'
}
