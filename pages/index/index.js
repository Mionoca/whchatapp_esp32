//index.js
//获取应用实例
const app = getApp()
const signer = require('../../signer.js')
 var mqtt = require('../../js/mqtt.js');
const CryptoJS = require('../../js/hmac-sha256.js');

Page({
  data: {
  },
  //事件处理函数
  send: function () {
    var serverUrl = 'wxs://iot-mqtts.cn-north-4.myhuaweicloud.com/mqtt'; //IoT平台mqtt对接地址
    var deviceId = '606e9e5dce15da02c0222c7a_test0601'; //请填写在平台注册的设备ID
    var secret = '11111111'; //请填写在平台注册的设备密钥
    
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
    }
  }
})
