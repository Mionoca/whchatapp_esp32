Page({
  /**
   * 页面的初始数据
   */
  data: {
      // iotdaHttpsHost: 'https://cfe048c2e1.st1.iotda-app.cn-north-4.myhuaweicloud.com',
      iotdaHttpsHost: 'https://720e1b4a1a.st1.iotda-app.cn-north-4.myhuaweicloud.com',
      iamDomainId: 'ff13b587b8cc4be4911a4c64c3411213', // 可选，优先使用域ID鉴权
      iamDomain: '', // 账号所属域名，通常与账号名一致
      iamName: '', // 填入你的华为云登录账号名
      iamPwd: '',  // 填入你的华为云登录密码
      // 填入北京四(cn-north-4)的Project ID。鼠标指到控制台右上角自己的名字->我的凭证->项目列表中找 cn-north-4 对应的项目ID
      projectId: 'c0dedd3506864ca8962623d654234434',
      // 直接填入你 ESP32 硬件对应的那个真实 Device ID
      esp32Id: '6a0337a0cbb0cf6bb95a288b_ESP32_savebox',
      log: '',
      token: '',
      // 新加UI状态
      isPolling: false,
      deviceData: null,
      objectKeys: [],
      reportTime: '',
      pollTimer: null
  },

  getIamDomainId(e) { this.setData({ iamDomainId: e.detail.value }) },
  getIamDomain(e) { this.setData({ iamDomain: e.detail.value }) },
  getIamName(e) { this.setData({ iamName: e.detail.value }) },
  getIamPwd(e) { this.setData({ iamPwd: e.detail.value }) },
  getProjectId(e) { this.setData({ projectId: e.detail.value }) },
  getEsp32Id(e) { this.setData({ esp32Id: e.detail.value }) },

  appendLog(msg) {
    let that = this;
    const time = new Date().toLocaleTimeString();
    that.setData({ log: `${that.data.log}\n[${time}] ${msg}` });
  },

  formatBeijingTime(rawTime) {
    if (!rawTime) return '';

    // 1) 处理 IoTDA 常见格式：20260413T162224Z
    if (typeof rawTime === 'string') {
      const compactMatch = rawTime.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      if (compactMatch) {
        const utcDate = new Date(Date.UTC(
          Number(compactMatch[1]),
          Number(compactMatch[2]) - 1,
          Number(compactMatch[3]),
          Number(compactMatch[4]),
          Number(compactMatch[5]),
          Number(compactMatch[6])
        ));
        return utcDate.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
      }
    }

    // 2) 处理时间戳（秒/毫秒）
    if (typeof rawTime === 'number') {
      const ms = rawTime < 1000000000000 ? rawTime * 1000 : rawTime;
      return new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
    }

    // 3) 处理 ISO 字符串或可被 Date 识别的字符串
    const parsed = new Date(rawTime);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
    }

    return String(rawTime);
  },

  explainIotdaAuthError(data) {
    if (!data || data.error_code !== 'IOTDA.000021') return;
    this.appendLog('IoTDA未授权/未开通：当前IAM用户未被IoTDA识别');
    this.appendLog('检查1：在 cn-north-4 区域开通 IoTDA 服务');
    this.appendLog('检查2：给该IAM用户授予 IoTDA FullAccess 权限');
    this.appendLog('检查3：项目ID必须是 cn-north-4 对应项目ID');
    this.appendLog('检查4：设备与当前账号在同一租户下');
  },

  validateBaseFields() {
    let that = this;
    if (!that.data.iamName || !that.data.iamPwd || !that.data.esp32Id) {
      wx.showToast({ title: '请填写完整参数', icon: 'none' });
      return false;
    }
    if (!that.data.iamDomainId && !that.data.iamDomain) {
      wx.showToast({ title: '请填写IAM域ID或域名', icon: 'none' });
      return false;
    }
    return true;
  },

  requestToken(onSuccess) {
    let that = this;
    if (!that.validateBaseFields()) return;

    const domainConfig = that.data.iamDomainId
      ? { id: that.data.iamDomainId }
      : { name: that.data.iamDomain };
    wx.showLoading({ title: '获取Token中' });
    that.appendLog('开始请求 IAM Token...');

    const scopeProject = that.data.projectId
      ? { id: that.data.projectId }
      : { name: "cn-north-4" };

    wx.request({
      url: 'https://iam.cn-north-4.myhuaweicloud.com/v3/auth/tokens',
      method: 'POST',
      data: {
        "auth": {
          "identity": {
            "methods": ["password"],
            "password": {
              "user": {
                "name": that.data.iamName,
                "password": that.data.iamPwd,
                "domain": domainConfig
              }
            }
          },
          "scope": {
            "project": scopeProject
          }
        }
      },
      success(res) {
        if (res.statusCode === 201) {
          const token = res.header['X-Subject-Token'] || res.header['x-subject-token'];
          that.setData({ token: token });
          that.appendLog('Token 获取成功');
          that.verifyTokenIdentity(token, function () {
            that.ensureProjectId(token, onSuccess);
          });
        } else {
          wx.hideLoading();
          if (res.statusCode === 401) {
            that.appendLog('401鉴权失败：请核对 IAM用户/密码/域名(或域ID)');
            that.appendLog('建议：优先填写 IAM域ID；账号处填写IAM用户名，不要填手机号/邮箱');
          }
          that.appendLog('Token获取失败: ' + JSON.stringify(res.data));
        }
      },
      fail(err) {
        wx.hideLoading();
        that.appendLog('Token网络请求失败: ' + err.errMsg);
      }
    });
  },

  ensureProjectId(token, onSuccess) {
    let that = this;
    if (that.data.projectId) {
      wx.hideLoading();
      if (typeof onSuccess === 'function') onSuccess(token);
      return;
    }

    that.appendLog('未填写项目ID，自动查询可访问项目...');
    wx.request({
      url: 'https://iam.cn-north-4.myhuaweicloud.com/v3/auth/projects',
      method: 'GET',
      header: {
        'X-Auth-Token': token
      },
      success(res) {
        if (res.statusCode === 200) {
          const projects = res.data.projects || [];
          const target = projects.find(function (item) { return item.name === 'cn-north-4'; });
          if (target && target.id) {
            that.setData({ projectId: target.id });
            that.appendLog('自动匹配项目ID成功: ' + target.id);
          } else {
            that.appendLog('未找到 cn-north-4 项目，请手动填写项目ID');
          }
        } else {
          that.appendLog('查询项目列表失败: ' + JSON.stringify(res.data));
        }
        wx.hideLoading();
        if (typeof onSuccess === 'function') onSuccess(token);
      },
      fail(err) {
        wx.hideLoading();
        that.appendLog('查询项目列表网络错误: ' + err.errMsg);
        if (typeof onSuccess === 'function') onSuccess(token);
      }
    });
  },

  verifyTokenIdentity(token, onSuccess) {
    let that = this;
    wx.request({
      url: 'https://iam.cn-north-4.myhuaweicloud.com/v3/auth/tokens',
      method: 'GET',
      header: {
        'X-Auth-Token': token,
        'X-Subject-Token': token
      },
      success(res) {
        const body = res.data || {};
        const user = (body.token && body.token.user) || {};
        const project = (body.token && body.token.project) || {};
        const domain = user.domain || {};
        if (user.name) that.appendLog('Token用户: ' + user.name);
        if (user.id) that.appendLog('Token用户ID: ' + user.id);
        if (domain.name || domain.id) that.appendLog('Token域: ' + (domain.name || '') + ' / ' + (domain.id || ''));
        if (project.name || project.id) that.appendLog('Token项目: ' + (project.name || '') + ' / ' + (project.id || ''));
        wx.hideLoading();
        if (typeof onSuccess === 'function') onSuccess(token);
      },
      fail() {
        wx.hideLoading();
        that.appendLog('已获取Token，但读取Token详情失败（不影响后续请求）');
        if (typeof onSuccess === 'function') onSuccess(token);
      }
    });
  },

  // 第一步：登录获取 Token，成功后立刻拉取 ESP32 设备数据
  loginAndFetch() {
    let that = this;
    if (that.data.isPolling) {
      that.stopPolling();
      return;
    }
    
    that.requestToken(function (token) {
      that.setData({ isPolling: true });
      that.startDataPolling(token);
    });
  },

  startDataPolling(token) {
    let that = this;
    // 立即查一次
    that.getDeviceShadow(token);
    
    // 清理旧定时器
    if (that.data.pollTimer) {
      clearInterval(that.data.pollTimer);
    }
    
      // 设置1秒轮询查数据，提高实时性
      const timer = setInterval(() => {
        that.getDeviceShadow(token, true); // true表示由于定时器触发，不显示loading
      }, 1000);    that.setData({ pollTimer: timer });
    that.appendLog("已开启自动接收模式（间隔5秒查影子）");
  },

  stopPolling() {
    let that = this;
    if (that.data.pollTimer) {
      clearInterval(that.data.pollTimer);
      that.setData({ 
        pollTimer: null,
        isPolling: false 
      });
      that.appendLog("已停止自动接收模式");
    }
  },

  // 页面卸载时清理定时器
  onUnload() {
    this.stopPolling();
  },

  // 第二步：查询 ESP32 设备的影子数据（拿到所有温湿度等最新状态）
  getDeviceShadow(token, isSilent = false) {
    let that = this;
    if (!that.data.projectId) {
      that.appendLog('缺少项目ID，无法查询设备数据');
      that.stopPolling();
      return;
    }
    
    if (!isSilent) wx.showLoading({ title: '正在查询...' });
    
    wx.request({
      url: `${that.data.iotdaHttpsHost}/v5/iot/${that.data.projectId}/devices/${that.data.esp32Id}/shadow`,
      method: 'GET',
      header: {
        'X-Auth-Token': token
      },
      success(res) {
        if (!isSilent) wx.hideLoading();
        if (res.statusCode === 200) {
          const shadowList = res.data.shadow || res.data.effectiveServices || [];
          if (!shadowList.length) {
            that.appendLog('查询成功，但暂无上报数据');
            return;
          }

          let firstItem = shadowList[0];
          let properties = {};
          let reportTime = '';

          if (firstItem.reported && firstItem.reported.properties) {
            properties = firstItem.reported.properties;
          } else if (firstItem.properties) {
            properties = firstItem.properties;
          } else {
            properties = firstItem;
          }

          reportTime = firstItem.eventTime
            || firstItem.event_time
            || firstItem.last_modified_time
            || (firstItem.reported && (firstItem.reported.event_time || firstItem.reported.eventTime))
            || '';

          // 提取元数据时间
          if (!reportTime && firstItem.metadata && firstItem.metadata.reported) {
            const metadataReported = firstItem.metadata.reported;
            const keys = Object.keys(metadataReported);
            if (keys.length) {
              const firstMeta = metadataReported[keys[0]] || {};
              reportTime = firstMeta.timestamp || firstMeta.ts || firstMeta.last_modified_time || '';
            }
          }

          const beijingTime = that.formatBeijingTime(reportTime) || "未知时间";
          
          // 只保留布尔类型的数据键值 (过滤掉数值和字符串)
          const booleanKeys = Object.keys(properties).filter(key => typeof properties[key] === 'boolean');

          // 渲染数据到UI
          that.setData({
            deviceData: properties,
            objectKeys: booleanKeys,
            reportTime: beijingTime
          });

        } else {
          that.explainIotdaAuthError(res.data);
          that.appendLog("获取数据失败: " + JSON.stringify(res.data));
          that.stopPolling();
        }
      },
      fail(err) {
        if (!isSilent) wx.hideLoading();
        that.appendLog("获取数据网络报错: " + err.errMsg);
      }
    });
  },

  // 第三步：向 ESP32 下发具体的指令 (如开锁/报警等)
  handleSendCmd(e) {
    let that = this;
    const cmdName = e.currentTarget.dataset.cmdname;
    const cmdKey = e.currentTarget.dataset.cmdkey;
    let cmdVal = e.currentTarget.dataset.val;

    // 格式转换：布尔值
    if (cmdVal === 'true') {
      cmdVal = true;
    } else if (cmdVal === 'false') {
      cmdVal = false;
    } 
    // 格式转换：如果是纯数字字符串（如 "10000", "0"），转为整型(int)
    else if (!isNaN(cmdVal) && cmdVal !== '') {
      cmdVal = parseInt(cmdVal, 10000);
    }

    if (!that.data.token) {
      that.appendLog('本地无Token，自动先获取Token...');
      that.requestToken(function () {
        that.executeDeviceCommand(cmdName, cmdKey, cmdVal);
      });
      return;
    }
    that.executeDeviceCommand(cmdName, cmdKey, cmdVal);
  },

  diagnoseAccess() {
    let that = this;
    if (!that.data.token) {
      that.appendLog('本地无Token，自动先获取Token后执行诊断...');
      that.requestToken(function () {
        that.runAccessDiagnosis();
      });
      return;
    }
    that.runAccessDiagnosis();
  },

  runAccessDiagnosis() {
    let that = this;
    if (!that.data.projectId) {
      that.appendLog('缺少项目ID，先点击一键获取数据让系统自动匹配项目ID');
      return;
    }
    wx.showLoading({ title: '权限诊断中' });
    that.appendLog('开始诊断：先获取设备列表...');

    wx.request({
      url: `${that.data.iotdaHttpsHost}/v5/iot/${that.data.projectId}/devices?limit=10&offset=0`,
      method: 'GET',
      header: {
        'X-Auth-Token': that.data.token
      },
      success(res) {
        if (res.statusCode === 200) {
          const devices = res.data.devices || [];
          const ids = devices.map(function (item) { return item.device_id; });
          that.appendLog('诊断结果1：当前Token可见设备数=' + devices.length);
          if (ids.length) {
            that.appendLog('诊断结果2：可见设备ID(前10)：' + ids.join(','));
          }

          const targetFound = ids.indexOf(that.data.esp32Id) !== -1;
          if (targetFound) {
            wx.hideLoading();
            that.appendLog('诊断结论：目标设备在当前租户可见，权限链路基本正常');
            return;
          }

          that.appendLog('诊断结果3：目标设备不在可见列表，继续单设备查询...');
          that.checkSingleDeviceVisible();
        } else {
          wx.hideLoading();
          that.explainIotdaAuthError(res.data);
          that.appendLog('诊断失败(设备列表): ' + JSON.stringify(res.data));
        }
      },
      fail(err) {
        wx.hideLoading();
        that.appendLog('诊断网络错误(设备列表): ' + err.errMsg);
      }
    });
  },

  checkSingleDeviceVisible() {
    let that = this;
    wx.request({
      url: `${that.data.iotdaHttpsHost}/v5/iot/${that.data.projectId}/devices/${that.data.esp32Id}`,
      method: 'GET',
      header: {
        'X-Auth-Token': that.data.token
      },
      success(res) {
        wx.hideLoading();
        if (res.statusCode === 200) {
          that.appendLog('诊断结论：单设备可查到，建议重新测试影子接口');
        } else {
          that.explainIotdaAuthError(res.data);
          that.appendLog('诊断结论：目标设备不可访问，极可能是设备不在当前账号租户/资源空间');
          that.appendLog('单设备查询返回: ' + JSON.stringify(res.data));
        }
      },
      fail(err) {
        wx.hideLoading();
        that.appendLog('诊断网络错误(单设备): ' + err.errMsg);
      }
    });
  },

  executeDeviceCommand(cmdName, cmdKey, cmdVal) {
    let that = this;
    if (!that.data.projectId) {
      that.appendLog('缺少项目ID，无法下发命令');
      return;
    }
    
    // 构造请求参数
    let commandData = {
        "service_id": "savebox_state", // 你定义的设备服务模型ID
      "command_name": cmdName,       // 动态获取：例如 'lock' 或 'alarm' 等
      "paras": {}
    };
    commandData.paras[cmdKey] = cmdVal;

    that.appendLog(`准备下发指令: ${cmdName} => ${cmdKey} = ${cmdVal}`);
    wx.showLoading({ title: '命令下发中...' });

    wx.request({
      url: `${that.data.iotdaHttpsHost}/v5/iot/${that.data.projectId}/devices/${that.data.esp32Id}/commands`,
      method: 'POST',
      header: {
        'X-Auth-Token': that.data.token
      },
      data: commandData,
      success(res) {
        wx.hideLoading();
        if (res.statusCode === 200 || res.statusCode === 201) {
            that.appendLog(`成功发送 [${cmdKey}=${cmdVal}]: \n` + JSON.stringify(res.data));
            wx.showToast({ title: '发令成功', icon: 'success' });
        } else {
          that.explainIotdaAuthError(res.data);
          that.appendLog(`下发失败 [${cmdKey}=${cmdVal}]: ` + JSON.stringify(res.data));
          wx.showToast({ title: '发令失败', icon: 'none' });
        }
      },
      fail(err) {
        wx.hideLoading();
        that.appendLog("指令请求网络错误: " + err.errMsg);
      }
    });
  },

  sendTestCommand() {
    let that = this;
    if (!that.data.projectId) {
      that.appendLog('缺少项目ID，无法下发命令');
      return;
    }
    wx.showLoading({ title: '命令下发中' });
    wx.request({
      url: `${that.data.iotdaHttpsHost}/v5/iot/${that.data.projectId}/devices/${that.data.esp32Id}/commands`,
      method: 'POST',
      header: {
        'X-Auth-Token': that.data.token
      },
      data: {
        "service_id": "savebox_state", // 注意替换成你真实的下发service_id
        "command_name": "push_data",   // 注意替换成你真实的下发命令名，比如 lock_control之类的
        "paras": {
          "lockState": true            // 具体的下发参数，根据你实际定义的填
        }
      },
      success(res) {
        wx.hideLoading();
        if (res.statusCode === 200 || res.statusCode === 201) {
            that.appendLog("下发命令成功: \n" + JSON.stringify(res.data));
        } else {
          that.explainIotdaAuthError(res.data);
            that.appendLog("下发失败: " + JSON.stringify(res.data));
        }
      },
      fail(err) {
        wx.hideLoading();
        that.appendLog("下发请求网络错误: " + err.errMsg);
      }
    });
  }
})
