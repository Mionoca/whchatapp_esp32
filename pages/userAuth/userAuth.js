// miniprogram/pages/userAuth.js

var app = getApp();
var self;
var mqtt = require('../../js/mqtt.js');
var CryptoJS = require('../../js/hmac-sha256.js');

Page({

  /**
   * 页面的初始数据
   */
  data: {
      host: 'iot-mqtts.cn-north-4.myhuaweicloud.com',
      deviceId:'606e9e5dce15da02c0222c7a_test0601',
      password:'11111111',
      log:''
  },

  getHost(e) {
    this.setData({
      host: e.detail.value
    })
  },

  getDeviceId(e) {
    this.setData({
      deviceId: e.detail.value
    })
  },

  getPassword(e) {
    this.setData({
      password: e.detail.value
    })
  },

  userAuth(e) {
    self = this;
    wx.request({
      url: 'https://iam.cn-north-4.myhuaweicloud.com:443/v3/auth/tokens',
      data: {
        "auth": {
          "identity": {
            "methods": ["password"],
            "password": {
              "user": {
                "name": this.data.iamName,
                "password": this.data.iamPassword,
                "domain": {
                  "name": this.data.iamName
                }
              }
            }
          },
          "scope": {
            "project": {
              "name": this.data.region
            }
          }
        }
        },
      header: {
        'content-type': 'application/json' // 默认值
      },
      method: "POST",
      success: function(res) {
        wx.setStorage({
          key: "iamName",
          data: self.data.iamName
        });
        wx.setStorage({
          key: "iamPassword",
          data: self.data.iamPassword
        });
        if (res.statusCode == 201) {
          app.globalData.token = res.header["X-Subject-Token"];
          self.setData({
            log: new Date() +':鉴权成功'
          })
          wx.showToast({
            title: '鉴权成功！！！',//这里打印出登录成功
            icon: 'success',
            duration: 1000
          })
        }else {
          console.log(res.data);
          self.setData({
            log: new Date() + "：鉴权失败：" + res.data.error.message
          })
          wx.showToast({
            title: '鉴权失败！！',
            icon: 'success',
            duration: 1500
          })
        }
      }
    })
  },

//事件处理函数
send(e)  {
  self = this;
  var serverUrl = 'wxs://iot-mqtts.cn-north-4.myhuaweicloud.com/mqtt'; //IoT平台mqtt对接地址
  var deviceId = '606e9e5dce15da02c0222c7a_test0601'; //请填写在平台注册的设备ID
  var secret = this.data.password; //请填写在平台注册的设备密钥
  
  
  //退避重连参数
  var minBackoff = 1000;
  var maxBackoff = 30 * 1000;
  var defaultBackoff = 1000;
  var retryTimes = 0;
  
  //连接参数设置
  var timestamp = dateFormat('YYYYmmddHH', new Date())
  const options = {
    username: deviceId,
    password: CryptoJS.HmacSHA256(secret, timestamp).toString(),
    clientId: getClientId(deviceId),
    keepalive: 60, //60s
    clean: true, //cleanSession不保持持久会话
    protocolVersion: 4 //MQTT v3.1.1
  }
  console.log(options)
  const client = mqtt.connect(serverUrl, options);
  client.on('connect', () => {
      log('mqttOverWebsocket onConnect');
      subScribeTopic();
      publishMessage();
    });

    client.on('message', (topic, message, packet) => {
      log('receive message topic:' + topic);
      log('receive message content:' + message.toString());
      //收到命令下发请求时，返回命令的响应
      sendResponse(topic.split("=")[1]);
    });

  //上报json数据，注意serviceId要与Profile中的定义对应
  function publishMessage() {
      let propertiesReportJson = {
          services: [
              {
                  properties: {
                      alarm: 1,
                      temperature: 22.670784,
                      humidity: 28.37673,
                      smokeConcentration: 29.97906
                  },
                  service_id: 'smokeDetector'
              }
          ]
      };
      let jsonMsg = JSON.stringify(propertiesReportJson);
      log('publish message topic is ' + getReportTopic());
      log('publish message is ' + jsonMsg);
      client.publish(getReportTopic(), jsonMsg);
      log('publish message successful');
  }

  //订阅接收命令topic
  function subScribeTopic() {
      log('subscribe topic ' + getCmdRequestTopic());
      client.subscribe(getCmdRequestTopic());
  }

  //属性上报topic
  function getReportTopic() {
      return '$oc/devices/' + deviceId + '/sys/properties/report';
  }

  //获取命令下发topic
  function getCmdRequestTopic() {
      return '$oc/devices/' + deviceId + '/sys/commands/#';
  }

  function sendResponse(requestId) {
      let responseReqJson = {
          result_code: 0,
          response_name: 'COMMAND_RESPONSE',
          paras: {result: 'success'}
      };
      let responseReq = JSON.stringify(responseReqJson);
      log('response topic is ' + getResponseTopic(requestId));
      log('response message is ' + responseReq);
      client.publish(getResponseTopic(requestId), responseReq);

  }

  function getResponseTopic(requestId) {
      return (
          '$oc/devices/' +
          deviceId +
          '/sys/commands/response/request_id=' +
          requestId
      );
  }

  function getClientId(deviceId) {
      return deviceId + '_0_0_' + timestamp;
  }

  function dateFormat(fmt, date) {
      let ret;
      const opt = {
          'Y+': date.getFullYear().toString(), // 年
          'm+': (date.getMonth() + 1).toString(), // 月
          'd+': date.getDate().toString(), // 日
          'H+': date.getHours().toString(), // 时
          'M+': date.getMinutes().toString(), // 分
          'S+': date.getSeconds().toString(), // 秒
          // 有其他格式化字符需求可以继续添加，必须转化成字符串
      };
      for (let k in opt) {
          ret = new RegExp('(' + k + ')').exec(fmt);
          if (ret) {
              fmt = fmt.replace(
                  ret[1],
                  ret[1].length === 1
                      ? opt[k]
                      : opt[k].padStart(ret[1].length, '0')
              );
          }
      }
      return fmt;
  }

  function log(msg) {
      console.log(dateFormat('YYYY-mm-dd HH:MM:SS', new Date()) + ' - ' + msg
      );
      //this.data.password
      self.data.log = dateFormat('YYYY-mm-dd HH:MM:SS', new Date()) + ' - ' + msg + '\r\n' + self.data.log
      self.setData({
        log: self.data.log
      })
  }
  
}


})